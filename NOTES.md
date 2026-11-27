# NOTES — A1

## Pertanyaan
- (belum ada)

## Catatan teknis
- **SheetJS (`xlsx`) untuk Tahap 8:** paket `xlsx` di registry npm berhenti di 0.18.5 dan punya advisory high (prototype pollution, ReDoS). Versi terbaru hanya dirilis di CDN SheetJS (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`), tetapi npm 12 menolak mengunduh tarball dari URL secara default. Putuskan di Tahap 8: unduh tarball ke `vendor/` lalu `npm install ./vendor/xlsx-0.20.3.tgz`, atau pakai 0.18.5 (risikonya kecil karena kita hanya *menulis* file, tidak mem-parse file dari luar).
