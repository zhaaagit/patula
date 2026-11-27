# NOTES — A1

## Pertanyaan
- (belum ada)

## Catatan teknis
- **SheetJS (`xlsx`) untuk Tahap 8:** paket `xlsx` di registry npm berhenti di 0.18.5 dan punya advisory high (prototype pollution, ReDoS). Versi terbaru hanya dirilis di CDN SheetJS (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`), tetapi npm 12 menolak mengunduh tarball dari URL secara default. Putuskan di Tahap 8: unduh tarball ke `vendor/` lalu `npm install ./vendor/xlsx-0.20.3.tgz`, atau pakai 0.18.5 (risikonya kecil karena kita hanya *menulis* file, tidak mem-parse file dari luar).
- **Seed (Tahap 2):** akun awal dibuat dengan nama/username `Owner`/`owner`, `Staf 1`/`staf1`, `Staf 2`/`staf2`, `no_hp` kosong. Nama asli diisi owner lewat halaman Pengguna (Tahap 10). Password minimal 8 karakter (aturan skrip seed, bukan aturan bisnis PRD). Sheet bawaan `Sheet1` tidak dihapus seed; boleh dihapus manual.
- **sheets.js:** setiap objek hasil `batchGet` punya properti tersembunyi `_row` (nomor baris di sheet) untuk `batchUpdate`; tidak ikut `JSON.stringify`. Kolom yang tidak disebut saat update tidak diubah. Hapus baris (dibutuhkan Tahap 6 untuk membatalkan Selesai) belum ada; ditambahkan di Tahap 6.
