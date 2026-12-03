# Patula.co SIM

Web internal untuk usaha cuci sepatu Patula.co (owner + staf): order multi-item, foto barang, nota WhatsApp, fee teknisi & ongkir, pengeluaran (khusus owner), dan laporan. Prototipe tugas akhir mata kuliah Sistem Informasi Manajemen. Acuan lengkap: `PRD.md`; kontrak API: `API.md`.

**Stack:** React 18 + Vite + Tailwind + Recharts · Cloudflare Pages Functions · Google Sheets API v4 (database) · Cloudflare R2 (foto).

**Demo:** `https://<nama-project>.pages.dev` _(isi setelah deploy, lihat `DEPLOY.md`)_

## Menjalankan lokal

```bash
npm install
npm run dev                       # frontend saja, pakai mock API
cp .dev.vars.example .dev.vars    # isi 4 nilai (jangan di-commit)
npm run build
npx wrangler pages dev -- npm run dev   # frontend + Functions + R2 lokal
npm test                          # Vitest
```

## Seed data

Mengisi header 7 sheet, 42 layanan (Lampiran A), dan 3 akun awal. Aman diulang (tidak menimpa/menduplikasi).

```bash
npm run seed -- <password_owner> <password_staf1> <password_staf2>
npm run check:sheets              # cek koneksi & header sheet
```

Password minimal 8 karakter. Nama asli staf diisi owner lewat halaman Pengguna.

## Akun uji

| Peran | Username | Password |
| --- | --- | --- |
| Owner | `owner` | lihat lampiran laporan |
| Staf | `staf1` | lihat lampiran laporan |
| Staf | `staf2` | lihat lampiran laporan |

Password tidak disimpan di repo.

## Mengunduh data ke Excel (owner)

1. Login sebagai owner → **Dashboard**.
2. Pilih periode, klik **Ekspor Excel**. File `.xlsx` (sheet Ringkasan, Order, Pengeluaran, Fee) dibuat di browser.
3. Alternatif: buka Google Sheets milik owner → File → Unduh → Microsoft Excel.

## Untuk A2 (frontend halaman Layanan, Pengeluaran, Fee Saya, Dashboard)

- **Mulai tanpa backend:** `npm run dev` memakai mock API (`.env.mock`); tidak perlu `.dev.vars`.
- **Rujukan:** `API.md` (kontrak endpoint) dan `PRD.md` (aturan bisnis BR-01..BR-14).
- **Wilayah file:** A2 memegang `src/pages/Services`, `Expenses`, `MyFees`, `Dashboard` beserta komponennya. A1 tidak mengedit file itu; permintaan A1 ke A2 ditulis di `NOTES-A2.md`.
- **Komponen bersama:** `src/components/ui/` hanya diubah jika disepakati berdua.
- **Dashboard:** masih placeholder. Ekspor Excel sudah siap di `src/lib/exportXlsx.js` (SheetJS dimuat dinamis); panggil dari tombol ekspor, data dari `GET /api/reports/export`. Detail di `NOTES.md`.
- **Sebelum push:** jalankan `npm run build` dan `npm test`.
- Deploy dan seed diurus A1 (`DEPLOY.md`).

## Keamanan

- Secret (`GOOGLE_SA_EMAIL`, `GOOGLE_SA_PRIVATE_KEY`, `SHEET_ID`, `SESSION_SECRET`) hanya ada di Cloudflare secrets dan `.dev.vars` (ada di `.gitignore`).
- Proteksi sheet (NFR-09): ikuti `SHEET-PROTECTION.md`.
