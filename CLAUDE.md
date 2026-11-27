# CLAUDE.md — Patula.co SIM

Web internal untuk usaha cuci sepatu Patula.co (owner + staf). Prototipe tugas akhir mata kuliah Sistem Informasi Manajemen.
**`PRD.md` adalah acuan utama. Baca bagian yang relevan sebelum menulis kode.** Jika PRD dan file ini bertentangan, ikuti PRD dan laporkan perbedaannya.

## Stack
- Frontend: React 18 + Vite, React Router, Tailwind CSS, Recharts
- Backend: Cloudflare Pages Functions, satu router catch-all `functions/api/[[path]].js`
- Database: Google Sheets API v4 via REST + `fetch` (JANGAN pakai library `googleapis`, tidak jalan di Workers)
- Foto: Cloudflare R2 (binding `FOTO`)
- Tes: Vitest untuk `server/rules.js` dan helper murni

## Pembagian wilayah kode (2 programmer)
| Wilayah | Pemilik |
| --- | --- |
| `functions/`, `server/`, `scripts/`, `wrangler.toml` | A1 |
| `src/lib/api.js`, `src/App.jsx` (routing), `src/components/layout/` | A1 |
| `src/pages/Login`, `Orders`, `OrderNew`, `OrderDetail`, `Users` + `src/components/order/` | A1 |
| `src/pages/Services`, `Expenses`, `MyFees`, `Dashboard` + komponennya | A2 |
| `src/components/ui/` (tombol, input, kartu, tabel) | bersama; ubah komponen yang sudah ada hanya jika disepakati |

**Agen yang bekerja untuk A1 tidak boleh mengedit file milik A2.** Jika perlu perubahan di sana, tulis catatan di `NOTES-A2.md`.

## Aturan wajib
1. **Aturan bisnis ada di PRD §6 (BR-01 s.d. BR-14).** Semua hitungan uang (subtotal, total, fee, ongkir, laba) ada di `server/rules.js` dan selalu dihitung ulang di backend. Jangan percaya angka dari browser.
2. **Akses Google Sheets hanya lewat `server/sheets.js`.** Satu request API = maks 1 `values:batchGet`; satu order = 1 tulis untuk semua barisnya (NFR-04). Retry 429/5xx maks 3× dengan jeda 1 s, 2 s, 4 s (NFR-05).
3. **Nama sheet dan kolom persis seperti PRD §10.** Jangan menambah, mengganti nama, atau mengubah urutan kolom tanpa persetujuan. Baca kolom berdasarkan nama header, bukan indeks angka.
4. **Setiap endpoint cek sesi lalu peran lebih dulu.** Tanpa sesi → 401, peran salah → 403, validasi gagal → 400 `{ "error": "pesan" }`. Pembatasan akses wajib di backend, bukan hanya disembunyikan di UI.
5. **Secret tidak boleh ada di kode atau repo.** Pakai Cloudflare secrets dan `.dev.vars` (masuk `.gitignore`). Frontend tidak pernah memanggil Google API.
6. **Format data (NFR-08):** uang = integer rupiah (`25000`); tanggal `YYYY-MM-DD`; tanggal-jam ISO 8601 `+07:00`; no. HP teks `628…`. Format `Rp25.000` hanya di tampilan (`Intl.NumberFormat('id-ID')`).
7. **Zona waktu `Asia/Jakarta` (BR-12).** Runtime Workers memakai UTC, jadi pakai helper waktu di `server/rules.js` untuk semua tanggal.
8. **Password:** hash PBKDF2-SHA256 via Web Crypto, salt acak per pengguna, **tepat 100.000 iterasi** (batas maksimum Web Crypto di Workers; nilai lebih tinggi akan error). Format simpan: `pbkdf2$100000$<salt_b64>$<hash_b64>`.
9. **UI mobile-first** mulai 360 px, tombol utama tinggi ≥ 44 px, semua teks berbahasa Indonesia, tampilkan indikator loading di setiap aksi.
10. Batas Zona 1 belum ditetapkan owner: pakai konstanta `AREA_GRATIS_KETERANGAN` di `server/rules.js`, jangan menulis angka atau nama kawasan di kode.
11. **Ekspor Excel dibuat di browser, bukan di backend** (pengecualian dari PRD §11 dan F-12, karena paket gratis Workers hanya memberi 10 ms CPU per request). `GET /api/reports/export` membalas **JSON** berisi baris untuk sheet Ringkasan, Order, Pengeluaran, dan Fee. File `.xlsx` dibuat di `src/lib/exportXlsx.js` memakai SheetJS (`xlsx`) yang dimuat dengan `import()` dinamis hanya saat tombol ekspor diklik, supaya bundle awal tetap kecil. Jangan mengimpor SheetJS di `functions/` atau `server/`.

## Cara kerja
- Kerjakan satu tahap per sesi, sesuai prompt yang diberikan. Jangan mengerjakan tahap berikutnya tanpa diminta.
- Sebelum menulis kode yang menyentuh lebih dari 3 file, tampilkan rencana singkat dulu.
- Setelah selesai: jalankan `npm run build` dan `npm test`, lalu laporkan file yang diubah dan cara mengujinya.
- Pilih solusi paling sederhana yang memenuhi PRD. Jika ada yang ambigu, catat di `NOTES.md` (bagian "Pertanyaan") dan jangan menebak aturan bisnis.
- Pesan commit dalam bahasa Indonesia, singkat: `feat(order): simpan order multi-item`.

## Perintah
- `npm run dev`: frontend Vite saja (pakai mock API)
- `npx wrangler pages dev -- npm run dev`: frontend + Functions lokal (butuh `.dev.vars`)
- `npm test`: Vitest
- `npm run seed`: isi header semua sheet + data Lampiran A + akun owner awal
