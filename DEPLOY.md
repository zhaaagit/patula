# Panduan Deploy — Cloudflare Pages

Semua layanan memakai paket gratis (NFR-10). Pastikan `main` sudah di-push ke GitHub dan `npm run build` + `npm test` lolos.

## 1. Login wrangler
```bash
npx wrangler login
npx wrangler whoami
```

## 2. Buat bucket R2 (binding FOTO)
R2 perlu diaktifkan dulu di dashboard Cloudflare (R2 Object Storage → Subscribe ke paket gratis).
```bash
npx wrangler r2 bucket create patula-foto
```
Nama bucket harus sama dengan `bucket_name` di `wrangler.toml`. Binding `FOTO` ikut terbaca dari `wrangler.toml` saat deploy.

## 3. Buat project Pages dari GitHub
Dashboard Cloudflare → **Workers & Pages → Create → Pages → Connect to Git**:
1. Pilih repo, branch produksi `main`.
2. Framework preset: **None** (atau Vite).
3. **Build command:** `npm run build`
4. **Build output directory:** `dist`
5. Environment variable build: `NODE_VERSION` = `20` (atau lebih baru).
6. **Save and Deploy**. Nama project harus `patula` (sesuai `wrangler.toml`), URL: `https://patula.pages.dev`.

Catatan: folder `vendor/` (tarball SheetJS) harus ikut ter-commit agar `npm install` di Cloudflare berhasil.

## 4. Isi secrets
Jalankan dari root repo (project harus sudah ada dari langkah 3).

```bash
npx wrangler pages secret put GOOGLE_SA_EMAIL --project-name patula
npx wrangler pages secret put GOOGLE_SA_PRIVATE_KEY --project-name patula
npx wrangler pages secret put SHEET_ID --project-name patula
npx wrangler pages secret put SESSION_SECRET --project-name patula
```
Setiap perintah meminta nilai lewat prompt (tidak tersimpan di riwayat shell).

- `GOOGLE_SA_EMAIL`: `client_email` dari JSON kunci service account.
- `GOOGLE_SA_PRIVATE_KEY`: `private_key` dari JSON (seluruh PEM `-----BEGIN PRIVATE KEY-----…`). Tempel apa adanya; `\n` literal juga diterima.
- `SHEET_ID`: bagian antara `/d/` dan `/edit` pada URL spreadsheet. Spreadsheet harus dibagikan ke email service account sebagai **Editor**.
- `SESSION_SECRET`: string acak ≥ 32 karakter. Buat dengan:
  ```bash
  openssl rand -base64 48
  ```

Tampilkan daftar untuk memeriksa: `npx wrangler pages secret list --project-name patula`.

Secret baru baru berlaku pada deploy berikutnya: **Deployments → Retry deployment**, atau push commit baru.

## 5. Seed data (sekali, dari laptop)
`.dev.vars` lokal berisi nilai yang sama dengan secrets.
```bash
npm run check:sheets
npm run seed -- <password_owner> <password_staf1> <password_staf2>
```

## 6. Uji dari HP
1. Buka `https://patula.pages.dev` di HP (data seluler, bukan hanya Wi-Fi).
2. Login `owner`.
3. Buat order uji + foto, cek muncul di Google Sheets.

## Pemecahan masalah
| Gejala | Penyebab / tindakan |
| --- | --- |
| Login error "exceeded CPU" / 1102 | PBKDF2 100.000 iterasi melewati 10 ms CPU paket gratis. Iterasi tidak boleh diturunkan (CLAUDE.md #8): catat di `NOTES.md` dan diskusikan dulu opsinya. |
| 500 saat membaca sheet | Spreadsheet belum dibagikan ke service account, atau `SHEET_ID` salah. |
| Foto gagal diunggah | Bucket `patula-foto` belum dibuat / binding `FOTO` tidak terbaca. |
| Perubahan secret tidak berlaku | Redeploy. |

## Cek tidak ada secret ter-commit
```bash
git log -p | grep -i "private key\|BEGIN PRIVATE"
```
Satu kecocokan di `server/` hanya templat PEM di kode (bukan kunci asli). Pastikan tidak ada blok `MII…` panjang.
