# Checklist Proteksi Google Sheets (NFR-09)

Tujuan: hanya akun owner dan service account yang bisa mengedit; baris header tidak boleh diubah. Dikerjakan manual oleh pemilik spreadsheet.

## A. Akses berbagi
- [ ] Buka spreadsheet → **Bagikan**.
- [ ] Akses umum: **Dibatasi** (bukan "Siapa saja yang memiliki link").
- [ ] Hanya ada: akun owner (Pemilik) dan email service account (**Editor**). Hapus orang lain, atau jadikan **Pelihat** bila perlu.
- [ ] Di pengaturan bagikan: matikan "Editor dapat mengubah izin dan berbagi".
- [ ] Staf tidak diberi akses ke spreadsheet; mereka hanya lewat aplikasi.

## B. Proteksi tiap sheet (7 sheet)
Ulangi untuk: `Pengguna`, `Layanan`, `Pelanggan`, `Order`, `Detail_Order`, `Pengeluaran`, `Fee_Staf`.
- [ ] Klik kanan tab sheet → **Lindungi sheet** (atau Data → Lindungi sheet dan rentang).
- [ ] **Setel izin** → **Batasi siapa yang dapat mengedit rentang ini** → **Hanya Anda dan** (centang) email service account.
- [ ] **Selesai**.
- [ ] Verifikasi: dengan akun lain (Pelihat), sel tidak bisa diedit.

## C. Baris header (baris 1)
Header dibaca backend berdasarkan nama, jadi tidak boleh diubah.
- [ ] Pada tiap sheet, pastikan baris 1 ikut terlindungi (proteksi sheet penuh di langkah B sudah mencakupnya).
- [ ] **Bekukan** baris 1 (Lihat → Bekukan → 1 baris).
- [ ] Jangan ganti nama tab, urutan kolom, atau menambah/menghapus kolom.

## D. Kebersihan
- [ ] Hapus tab bawaan `Sheet1` (tidak dipakai).
- [ ] Jangan mengurutkan (sort) atau memfilter data langsung di sheet; ini mengacaukan nomor baris. Pakai salinan untuk analisis (File → Buat salinan).
- [ ] Aktifkan riwayat versi: File → Riwayat versi; beri nama versi sebelum perubahan manual.

## E. Kunci service account
- [ ] File JSON kunci tidak disimpan di repo, email, atau chat; hanya di Cloudflare secrets dan `.dev.vars`.
- [ ] Bila kunci pernah bocor: Google Cloud Console → IAM → Service Accounts → Keys → hapus kunci lama, buat baru, perbarui secret (lihat `DEPLOY.md` langkah 4).

## F. Uji akhir
- [ ] Aplikasi tetap bisa membuat order (service account masih bisa menulis).
- [ ] Akun Google non-owner tidak bisa menyunting sel.
