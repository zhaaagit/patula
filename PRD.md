# PRD — Sistem Informasi Manajemen Patula.co

> Acuan utama untuk membangun prototipe (Tahap 4). Dokumen pendamping: *Patula.co – Perancangan Sistem* (diagram proses usulan, use case, ERD).

---

## 1. Ringkasan

Patula.co adalah usaha jasa cuci dan perawatan sepatu, tas, topi, sandal, dan helm. Saat ini owner mencatat order dan keuangan secara manual di Excel, yang memakan waktu. Kita membangun **web internal** yang dipakai owner dan staf untuk:

- mencatat order (satu nota, banyak item) beserta foto barang,
- mengirim nota ke pelanggan lewat WhatsApp,
- mencatat pengeluaran (khusus owner),
- menghitung otomatis fee teknisi, ongkir pengantar, pendapatan, dan laba.

**Prinsip utama:** staf cukup input order sekali; semua rekap dihitung sistem.

## 2. Masalah

| Masalah saat ini | Dampak |
| --- | --- |
| Order dicatat manual di Excel | Owner menghabiskan waktu untuk input dan rekap |
| Nota ditulis/diketik ulang untuk pelanggan | Lambat dan rawan salah hitung |
| Fee teknisi dan ongkir dihitung manual | Rawan selisih dan sengketa dengan staf |
| Laporan keuangan harus direkap sendiri | Owner tidak bisa melihat kondisi usaha secara cepat |

## 3. Tujuan & ukuran keberhasilan

| Tujuan | Ukuran keberhasilan (diuji di Tahap 5) |
| --- | --- |
| Input order cepat | Staf bisa input order 1–3 item + foto dan mengirim nota WA dalam ±2 menit |
| Tanpa rekap manual | Owner melihat pendapatan, pengeluaran, laba, fee, dan ongkir per periode tanpa membuka Excel |
| Fee dan ongkir akurat | Fee teknisi = 30% harga layanan dan ongkir luar area = 100% ke pengantar, cocok dengan hitungan manual pada data uji |
| Bisa dipakai dari HP | Semua halaman staf nyaman dipakai di layar HP (lebar 360 px) |
| Data tetap milik owner | Semua data tersimpan di Google Sheets owner dan bisa diunduh ke Excel |

## 4. Pengguna & hak akses

Hanya ada **dua peran login**. Tidak ada peran kurir terpisah: antar-jemput dikerjakan staf atau owner. Owner bisa mengerjakan semua tugas staf (mencuci, mengantar, input order).

| Kemampuan | Staf | Owner |
| --- | :---: | :---: |
| Login | ✓ | ✓ |
| Input order, upload foto, kirim nota WA | ✓ | ✓ |
| Lihat & cari semua order | ✓ | ✓ |
| Ambil job (treatment) yang belum diambil, lepas job miliknya yang belum dikerjakan (BR-17) | ✓ | ✓ |
| Tunjuk / pindahkan teknisi suatu treatment (BR-17) | ✗ | ✓ |
| Tandai treatment **yang ia kerjakan** sudah dikerjakan (BR-16) | ✓ | ✓ (semua treatment) |
| Cek hasil (QA), kembalikan treatment untuk dikerjakan ulang, tandai order Selesai | ✗ | ✓ |
| Catat pengeluaran | ✗ | ✓ |
| Lihat fee & ongkir **milik sendiri** | ✓ | ✓ |
| Lihat fee & ongkir **semua orang** | ✗ | ✓ |
| Lihat dashboard, laba, laporan, ekspor | ✗ | ✓ |
| Kelola layanan & harga | ✗ | ✓ |
| Kelola pengguna | ✗ | ✓ |
| Edit / hapus order | ✗ | ✓ (hapus hanya order `Proses`) |

**Pelanggan** tidak login. Pelanggan hanya menerima nota lewat WhatsApp.

> Semua pembatasan akses **wajib dicek di backend**, bukan hanya disembunyikan di tampilan.

## 5. Ruang lingkup

**Masuk prototipe:**
login, master layanan, pelanggan, input order multi-item, upload foto ke R2, nota WhatsApp, daftar & cari order, tandai Selesai, pengeluaran, fee & ongkir saya, dashboard & laporan, ekspor Excel, kelola pengguna.

**Tidak masuk prototipe:**
- payment gateway / pembayaran online (QRIS hanya dicatat sebagai metode bayar),
- portal atau pelacakan order untuk pelanggan,
- pengiriman WhatsApp otomatis lewat API berbayar (cukup link `wa.me`),
- stok bahan / inventaris,
- hitung ongkir otomatis dari jarak atau harga GoSend (ongkir luar area diketik manual),
- multi-cabang,
- aplikasi Android native.

## 6. Aturan bisnis

| Kode | Aturan |
| --- | --- |
| BR-01 | Satu order = satu nota, berisi satu atau banyak item (sepatu, tas, topi, sandal, helm). |
| BR-02 | Status order hanya dua: `Proses` → `Selesai`. Tidak ada status antara. |
| BR-03 | Metode bayar: `Cash` atau `QRIS`. |
| BR-04 | Harga dan fee setiap item **disalin** dari sheet Layanan saat order dibuat. Perubahan harga kemudian tidak mengubah nota lama. |
| BR-05 | Fee teknisi = **30% dari harga layanan** (nominal tersimpan per layanan di sheet Layanan). |
| BR-06 | Teknisi dicatat **per item** (`id_teknisi`), sehingga satu nota bisa berisi beberapa treatment yang dikerjakan orang berbeda. |
| BR-07 | Ongkir hanya berlaku untuk antar-jemput **di luar area gratis**. Ambil sendiri dan antar-jemput area gratis (ongkir 0) tidak memberi imbalan apa pun kepada pengantar. Ongkir luar area diketik manual oleh staf dengan acuan harga ojol (mis. GoSend). Satu nota = **satu ongkir** untuk jemput dan antar sekaligus, 100% menjadi hak **satu** orang pengantar (staf/owner). |
| BR-08 | Saat order ditandai Selesai, sistem menulis ke sheet Fee_Staf: satu baris `fee` per teknisi (jumlah fee item yang ia kerjakan) dan satu baris `ongkir` untuk pengantar (jika ongkir > 0). |
| BR-09 | Pendapatan diakui pada `tanggal_selesai`. |
| BR-10 | Laba bersih = Σ subtotal order Selesai − Σ fee teknisi − Σ pengeluaran. Ongkir tidak dihitung sebagai pendapatan usaha karena seluruhnya diteruskan ke pengantar. |
| BR-11 | Staf tidak bisa melihat laba maupun fee/ongkir orang lain. |
| BR-12 | Semua tanggal memakai zona waktu `Asia/Jakarta`. |
| BR-13 | Setiap order punya `jenis_antar` dengan tiga nilai: `ambil_sendiri`, `antar_gratis` (area gratis), `antar_berbayar` (luar area). Aturan isiannya ada di tabel §6.1. |
| BR-15 | Satu baris `Detail_Order` = satu **treatment**. Beberapa treatment pada **satu barang** (mis. satu sepatu: Deep Clean + Repaint Sol) memakai `id_barang` yang sama dan boleh dikerjakan teknisi berbeda. Fee tetap per treatment (BR-05, BR-06). `jenis_barang` harus sama dalam satu `id_barang`. Foto dimiliki barang, bukan treatment (F-05). *(Perubahan PRD disetujui owner.)* |
| BR-17 | Teknisi **tidak ditunjuk saat input order**. Setiap treatment awalnya belum punya teknisi (job tersedia). Teknisi **mengambil job sendiri** per treatment; sistem mencatat akun yang login sebagai `id_teknisi` (tidak dipilih dari dropdown). Job yang sudah diambil orang lain tidak bisa diambil. Teknisi boleh melepas job miliknya selama `status_kerja` masih `Belum`. Owner boleh menunjuk atau memindahkan teknisi (mis. ada staf tidak masuk). Fee treatment yang belum diambil boleh dilihat semua staf (pengecualian BR-11). *(Revisi disetujui owner.)* |
| BR-14 | Ongkir tidak dihitung otomatis dari jarak atau tarif ojol. Staf mengecek estimasi harga di aplikasi ojol, lalu mengetik nominalnya; sistem hanya memvalidasi dan membagikannya ke pengantar. |
| BR-16 | Setiap treatment punya `status_kerja`: `Belum` → `Sudah`. Teknisi treatment itu (atau owner) menandai `Sudah` setelah mengerjakannya. Order hanya bisa ditandai **Selesai oleh owner**, setelah owner mengecek hasilnya langsung di tempat (QA) dan semua treatment `Sudah`. Jika hasil belum layak, owner mengembalikan treatment ke `Belum` agar dikerjakan ulang. Mengganti teknisi mengembalikan treatment ke `Belum`. Status order tetap dua (BR-02). *(Revisi disetujui owner.)* |

### 6.1 Area antar-jemput & ongkir (batas zona ditentukan owner)

| `jenis_antar` | Kapan dipakai | `ongkir` | `id_pengantar` | Fee_Staf jenis `ongkir` |
| --- | --- | --- | --- | --- |
| `ambil_sendiri` | Pelanggan datang dan mengambil sendiri | 0 (dikunci) | kosong | tidak dibuat |
| `antar_gratis` | Alamat jemput/antar di **Zona 1** | 0 (dikunci) | wajib, hanya untuk catatan siapa yang mengantar (tanpa imbalan) | tidak dibuat |
| `antar_berbayar` | Alamat jemput/antar di **Zona 2** | wajib > 0, diketik staf | wajib | dibuat, 100% ke pengantar |

| Zona | Batas | Tarif |
| --- | --- | --- |
| **Zona 1: gratis** | Sekitar UNNES; batas pastinya **ditentukan owner** (belum ditetapkan) | Rp0 |
| **Zona 2: berbayar** | Di luar Zona 1 | Mengikuti estimasi harga ojol (mis. GoSend) untuk rute yang sama; pembulatan ditentukan owner |

- Batas Zona 1 sepenuhnya ditentukan owner. Selama belum ditetapkan, jangan menulis angka atau daftar kawasan di kode; sediakan satu teks konstanta di `server/rules.js` (`AREA_GRATIS_KETERANGAN`) yang ditampilkan sebagai teks bantuan di form, dan isi setelah owner memutuskan.
- Form order menampilkan teks bantuan singkat tentang batas Zona 1, supaya staf konsisten memilih jenis antar.
- Sistem tidak memeriksa alamat pelanggan; staf yang memilih zona. Karena itu laporan menampilkan jumlah antar-jemput gratis vs berbayar, agar owner bisa memantau apakah area gratis terlalu longgar.

## 7. Kebutuhan fungsional

Prioritas: **P0** = wajib untuk demo Tahap 4 · **P1** = penting, dikerjakan jika waktu cukup.

### F-01 Login · P0
*Sebagai staf/owner, saya ingin login agar hanya orang Patula yang bisa memakai sistem.*
- [ ] Login dengan username + password; password dicek terhadap `password_hash` di sheet Pengguna.
- [ ] Login berhasil → cookie sesi `HttpOnly`, `Secure`, `SameSite=Lax` berisi token bertanda tangan (HMAC) dengan `id_pengguna` dan `peran`, berlaku 7 hari.
- [ ] Login gagal → pesan "Username atau password salah" (tanpa menyebut mana yang salah).
- [ ] Pengguna dengan `aktif = FALSE` tidak bisa login.
- [ ] Setelah login, staf diarahkan ke halaman Order; owner ke Dashboard.
- [ ] Tombol Logout menghapus sesi.

### F-02 Master layanan · P0 (lihat) / P1 (kelola)
*Sebagai owner, saya ingin mengatur daftar layanan, harga, dan fee teknisi.*
- [ ] Data awal 42 layanan diisi dari Lampiran A.
- [ ] Owner bisa tambah, ubah, dan nonaktifkan layanan (bukan hapus permanen, agar order lama tetap valid).
- [ ] Saat harga diisi, `fee_teknisi` otomatis terisi 30% dari harga (dibulatkan ke ratusan terdekat) dan masih bisa diubah owner.
- [ ] Layanan nonaktif tidak muncul di form input order.

### F-03 Pelanggan · P0
*Sebagai staf, saya ingin memilih pelanggan lama atau menambah pelanggan baru dengan cepat saat input order.*
- [ ] Pencarian pelanggan berdasarkan nama atau no. HP (minimal 2 karakter).
- [ ] Tambah pelanggan baru langsung dari form order (nama, no. HP, alamat opsional).
- [ ] No. HP dinormalisasi otomatis ke format `628xxxxxxxxx` (dari `08…`, `+62…`, atau `8…`).
- [ ] No. HP yang sudah terdaftar tidak boleh dibuat dobel; sistem menawarkan pelanggan yang sudah ada.

### F-04 Input order · P0
*Sebagai staf, saya ingin mencatat order satu nota berisi banyak item.*
- [ ] Form berisi: pelanggan, daftar barang (jenis barang, foto), tiap barang berisi satu atau lebih treatment (layanan; teknisi tidak dipilih, BR-17), **jenis antar-jemput** (`ambil_sendiri` / `antar_gratis` / `antar_berbayar`), ongkir, pengantar, metode bayar.
- [ ] Barang dan treatment bisa ditambah/dihapus sebelum disimpan; minimal 1 barang dengan 1 treatment. Satu barang boleh punya banyak treatment dengan teknisi berbeda (BR-15).
- [ ] Subtotal dan total dihitung otomatis di layar; backend **menghitung ulang** dari harga di sheet Layanan (tidak percaya angka dari browser).
- [ ] Kolom ongkir terkunci `0` untuk `ambil_sendiri` dan `antar_gratis`; terbuka dan wajib > 0 hanya untuk `antar_berbayar`.
- [ ] Untuk `antar_gratis` dan `antar_berbayar`, kolom pengantar wajib diisi (staf/owner); untuk `ambil_sendiri` harus kosong. Backend menolak ongkir > 0 pada jenis selain `antar_berbayar` (NFR-07).
- [ ] Satu nota hanya punya **satu** ongkir dan **satu** pengantar, walaupun jemput dan antar dilakukan terpisah.
- [ ] Teknisi tidak diisi saat input; semua treatment tersimpan sebagai job tersedia dan diambil teknisi sebelum Selesai (BR-17).
- [ ] Simpan → nomor nota otomatis `PTL-YYMMDD-NNN` (urut per hari), status `Proses`.
- [ ] Satu order disimpan dengan **satu** permintaan tulis ke Google Sheets (lihat NFR-04).
- [ ] Setelah tersimpan, tampil ringkasan nota dan tombol **Kirim Nota WA**.

### F-05 Upload foto barang · P0
*Sebagai staf, saya ingin memotret kondisi awal barang sebagai bukti.*
- [ ] Ambil foto dari kamera HP atau galeri (`<input type="file" accept="image/*" capture="environment">`).
- [ ] Foto dikompres di browser sebelum diunggah: sisi terpanjang maks 1280 px, JPEG kualitas ±0,8.
- [ ] Ukuran setelah kompres maks 1 MB; format selain JPG/PNG/WEBP ditolak.
- [ ] File disimpan di R2 dengan kunci `orders/{id_order}/{id_detail}.jpg`; hanya kunci yang disimpan di sheet.
- [ ] Foto bisa dilihat dari detail order lewat endpoint backend (bucket tidak publik).
- [ ] Foto opsional per **barang** (tidak memblokir simpan order); disimpan di baris treatment pertama barang itu, kolom `foto_key` baris lain kosong.

### F-06 Nota WhatsApp · P0
*Sebagai staf, saya ingin mengirim nota ke pelanggan dengan satu klik.*
- [ ] Tombol membuka `https://wa.me/{no_hp}?text={nota_ter-encode}` di tab baru.
- [ ] Format teks mengikuti Lampiran B.
- [ ] Nota bisa dikirim ulang dari halaman detail order kapan saja.

### F-07 Daftar & cari order · P0
- [ ] Daftar order terbaru di atas, dengan filter status (Proses / Selesai / Semua) dan rentang tanggal.
- [ ] Cari berdasarkan no. nota, nama pelanggan, atau no. HP.
- [ ] Tab "Antar-jemput saya" menampilkan order dengan `id_pengantar` = pengguna yang login.
- [ ] Tab "Job tersedia" menampilkan order `Proses` yang masih punya treatment tanpa teknisi; tab "Job saya" menampilkan order `Proses` yang punya treatment milik pengguna login yang belum `Sudah` (BR-17).
- [ ] Di detail order, treatment tanpa teknisi punya tombol **Ambil job**; teknisi pemilik job punya tombol **Lepas job** selama belum dikerjakan. Jika job keburu diambil orang lain, sistem menolak dan menyebut namanya.
- [ ] Detail order menampilkan item, foto, teknisi, status pengerjaan tiap treatment, total, dan tombol Kirim Nota / Tandai Selesai (owner).
- [ ] **Owner bisa menghapus order salah input** (P1): tombol Hapus Order di halaman detail, dengan konfirmasi ketik nomor nota. Baris Order, Detail_Order, dan Fee_Staf order itu ikut terhapus. Hanya untuk order `Proses`; order `Selesai` harus dibatalkan dulu (F-08).

### F-08 Tandai order Selesai · P0
- [ ] Teknisi menandai treatment yang ia kerjakan "sudah dikerjakan" (BR-16); staf tidak bisa menandai treatment orang lain.
- [ ] **Hanya owner** yang bisa menandai order Selesai, setelah QA di tempat. Staf yang mencoba → 403.
- [ ] Owner bisa mengembalikan treatment ke "belum dikerjakan" agar teknisi mengerjakan ulang.
- [ ] Hanya order berstatus `Proses` yang bisa ditandai Selesai.
- [ ] Semua item harus sudah diambil teknisi dan berstatus `Sudah`; jika belum, sistem menolak dan menjelaskan alasannya.
- [ ] Konfirmasi sebelum menyimpan ("Tandai PTL-261119-003 selesai?").
- [ ] Sistem mengisi `tanggal_selesai` dan menulis baris Fee_Staf sesuai BR-08.
- [ ] Order Selesai tidak bisa diubah staf; owner bisa membatalkan status Selesai (P1), dan baris Fee_Staf terkait ikut dihapus.

### F-09 Pengeluaran · P0
- [ ] Form: tanggal (default hari ini), kategori, nominal, keterangan.
- [ ] Kategori awal: Bahan & sabun, Peralatan, Listrik & air, Sewa, Gaji, Transport, Lain-lain (bisa ditambah owner, P1).
- [ ] Nominal wajib angka > 0.
- [ ] **Hanya owner** yang bisa membuka menu, halaman, dan endpoint pengeluaran; staf mendapat `403`.

### F-10 Fee & ongkir saya · P0
- [ ] Menampilkan total fee dan total ongkir pengguna yang login untuk periode terpilih (default bulan ini), plus rinciannya per order.
- [ ] Data hanya milik pengguna yang login (dicek di backend).

### F-11 Dashboard & laporan (owner) · P0
- [ ] Pilihan periode: hari ini, minggu ini, bulan ini, rentang bebas.
- [ ] Kartu ringkas: jumlah order Selesai, pendapatan (Σ subtotal), total ongkir, total fee teknisi, total pengeluaran, **laba bersih** (BR-10), jumlah order masih Proses.
- [ ] Grafik pendapatan per hari (garis) untuk periode terpilih.
- [ ] Grafik pengeluaran per kategori (batang).
- [ ] Tabel rekap fee & ongkir per orang.
- [ ] Tabel 5 layanan terlaris (jumlah item & pendapatan).
- [ ] Rekap jenis antar: jumlah order `ambil_sendiri`, `antar_gratis`, dan `antar_berbayar` pada periode terpilih.
- [ ] Semua angka dihitung di backend dari satu `batchGet`; hasil di-cache maks 5 menit.

### F-12 Ekspor laporan · P1
- [ ] Owner bisa mengunduh laporan periode terpilih sebagai `.xlsx` (sheet: Ringkasan, Order, Pengeluaran, Fee).
- [ ] File `.xlsx` dibuat **di browser** (SheetJS, dimuat hanya saat tombol ekspor diklik), bukan di backend, karena paket gratis Workers hanya memberi 10 ms CPU per request. Backend cukup mengirim datanya dalam bentuk JSON.
- [ ] Alternatif minimal: owner membuka Google Sheets langsung (File → Download → Excel).

### F-13 Kelola pengguna · P1
- [ ] Owner bisa menambah pengguna (nama, username, password awal, peran, no. HP) dan menonaktifkannya.
- [ ] Owner bisa mereset password pengguna.
- [ ] Minimal satu owner aktif harus selalu ada.

## 8. Kebutuhan non-fungsional

| Kode | Kebutuhan |
| --- | --- |
| NFR-01 Tampilan | Mobile-first, mulai lebar 360 px. Tombol utama minimal 44 px tinggi. Bahasa antarmuka: Indonesia. |
| NFR-02 Kecepatan | Halaman tampil < 3 detik di 4G; simpan order < 3 detik di luar waktu unggah foto. Tampilkan indikator loading di setiap aksi. |
| NFR-03 Kuota Google Sheets API | Batas efektif **60 baca + 60 tulis per menit** (satu service account). Gratis; jika terlampaui muncul HTTP 429. |
| NFR-04 Hemat permintaan | Satu halaman = maks 1 `values:batchGet`. Satu order = 1 `values:batchUpdate`/`append` untuk semua barisnya. Jangan membaca/menulis per sel. |
| NFR-05 Retry | Jika Sheets API membalas 429/5xx, coba ulang maks 3× dengan jeda 1 s, 2 s, 4 s. |
| NFR-06 Keamanan | Kredensial service account, `SESSION_SECRET`, dan binding R2 hanya ada di backend (Cloudflare secrets). Frontend tidak pernah memanggil Google API langsung. Password disimpan sebagai hash PBKDF2 (Web Crypto, salt per pengguna, ≥100.000 iterasi). |
| NFR-07 Validasi | Semua input divalidasi ulang di backend (tipe, wajib isi, angka ≥ 0, peran). |
| NFR-08 Format data | Angka uang disimpan sebagai angka murni (`25000`, bukan `"Rp25.000"`). Tanggal `YYYY-MM-DD`, tanggal-jam ISO 8601 `+07:00`. No. HP sebagai teks `628…`. |
| NFR-09 Integritas sheet | Sheet di Google Sheets diproteksi; hanya akun owner dan service account yang bisa mengedit. Baris header tidak boleh diubah. |
| NFR-10 Biaya | Seluruh layanan memakai paket gratis: Cloudflare Pages + Functions, R2, Google Sheets API. |

## 9. Arsitektur & stack

```
[Browser HP/Laptop]
  React + Vite (SPA)
        │  fetch /api/*  (cookie sesi)
        ▼
[Cloudflare Pages Functions]  functions/api/[[path]].js
  ├─ auth (cookie HMAC, cek peran)
  ├─ Google Sheets REST API  ── service account (JWT RS256 via Web Crypto)
  └─ R2 binding (FOTO)       ── foto barang
        │
        ▼
[Google Sheets milik owner]   7 sheet = 7 entitas
[Cloudflare R2 bucket]        foto barang
```

| Lapisan | Pilihan |
| --- | --- |
| Frontend | React 18 + Vite, React Router, Tailwind CSS, Recharts (grafik) |
| Backend | Cloudflare Pages Functions (JavaScript), satu router catch-all |
| Database | Google Sheets via Sheets API v4 (REST, **bukan** library `googleapis` karena tidak jalan di Workers) |
| Penyimpanan file | Cloudflare R2 (binding `FOTO`) |
| Hosting | Cloudflare Pages (gratis) |

### Struktur folder

```
patula/
├─ src/                      # React app
│  ├─ pages/                 # Login, Orders, OrderNew, OrderDetail, Expenses, MyFees, Dashboard, Services, Users
│  ├─ components/
│  ├─ lib/api.js             # wrapper fetch ke /api
│  └─ main.jsx
├─ functions/
│  └─ api/
│     └─ [[path]].js         # router semua endpoint /api/*
├─ server/                   # helper backend (diimpor oleh router, bukan route)
│  ├─ sheets.js              # token service account, batchGet, append, update
│  ├─ auth.js                # hash password, tanda tangan & cek cookie
│  └─ rules.js               # hitung total, fee, laba (BR-04 s.d. BR-10)
├─ PRD.md
├─ wrangler.toml
└─ package.json
```

### Variabel lingkungan (Cloudflare secrets / bindings)

| Nama | Isi |
| --- | --- |
| `GOOGLE_SA_EMAIL` | Email service account |
| `GOOGLE_SA_PRIVATE_KEY` | Private key service account (PEM) |
| `SHEET_ID` | ID spreadsheet Google Sheets owner (dibagikan sebagai Editor ke service account) |
| `SESSION_SECRET` | String acak ≥ 32 karakter untuk tanda tangan cookie |
| `FOTO` | Binding bucket R2 |

## 10. Model data (Google Sheets)

Satu entitas = satu sheet. Baris 1 = header persis seperti nama kolom di bawah.

| Sheet | Kolom (urutan) |
| --- | --- |
| **Pengguna** | `id_pengguna`, `nama`, `username`, `password_hash`, `peran` (owner/staf), `no_hp`, `aktif` (TRUE/FALSE) |
| **Pelanggan** | `id_pelanggan`, `nama`, `no_hp`, `alamat`, `dibuat_pada` |
| **Layanan** | `id_layanan`, `nama_layanan`, `harga`, `fee_teknisi`, `aktif` |
| **Order** | `id_order`, `tanggal_masuk`, `id_pelanggan`, `id_penginput`, `id_pengantar`, `jenis_antar`, `subtotal`, `ongkir`, `total`, `metode_bayar`, `status`, `tanggal_selesai`, `dibuat_pada` |
| **Detail_Order** | `id_detail`, `id_order`, `id_layanan`, `id_teknisi`, `jenis_barang`, `harga`, `fee_teknisi`, `foto_key`, `id_barang`, `status_kerja` (Belum/Sudah) |
| **Fee_Staf** | `id_fee`, `id_order`, `id_pengguna`, `jenis` (fee/ongkir), `nominal`, `tanggal` |
| **Pengeluaran** | `id_pengeluaran`, `tanggal`, `kategori`, `nominal`, `keterangan`, `id_pencatat`, `dibuat_pada` |

### Format ID

| Entitas | Format | Contoh |
| --- | --- | --- |
| Order (= no. nota) | `PTL-YYMMDD-NNN` | `PTL-261119-003` |
| Detail_Order | `{id_order}-NN` | `PTL-261119-003-02` |
| Barang (`Detail_Order.id_barang`) | `{id_order}-B{N}` | `PTL-261119-003-B1` |
| Pelanggan | `PLG-NNNN` | `PLG-0042` |
| Layanan | `LAY-NNN` | `LAY-007` |
| Pengguna | `USR-NN` | `USR-03` |
| Fee_Staf | `FEE-{id_order}-NN` | `FEE-PTL-261119-003-01` |
| Pengeluaran | `EXP-YYMMDD-NNN` | `EXP-261119-001` |

> Nomor urut `NNN` dihitung dari jumlah baris hari itu + 1. Risiko dua staf menyimpan di detik yang sama sangat kecil untuk skala Patula; untuk prototipe cukup dicek ulang setelah append, dan jika dobel ditambah sufiks `-B`.

## 11. Spesifikasi API

Semua endpoint di bawah `/api`, format JSON, butuh cookie sesi kecuali login. Peran tidak sesuai → `403`. Tanpa sesi → `401`. Validasi gagal → `400` dengan `{ "error": "pesan" }`.

| Method | Path | Peran | Keterangan |
| --- | --- | --- | --- |
| POST | `/api/login` | – | Body `{username, password}` → set cookie, balas `{id_pengguna, nama, peran}` |
| POST | `/api/logout` | semua | Hapus cookie |
| GET | `/api/me` | semua | Data pengguna yang login |
| GET | `/api/services` | semua | Daftar layanan aktif (owner: `?all=1` termasuk nonaktif) |
| POST / PATCH | `/api/services`, `/api/services/:id` | owner | Tambah / ubah / nonaktifkan layanan |
| GET | `/api/customers?q=` | semua | Cari pelanggan (nama/no. HP) |
| POST | `/api/customers` | semua | Tambah pelanggan |
| GET | `/api/orders?status=&from=&to=&q=&pengantar=me&job=tersedia\|saya` | semua | Daftar order + ringkasan item |
| GET | `/api/orders/:id` | semua | Detail order + item |
| POST | `/api/orders` | semua | Buat order (lihat contoh di bawah) |
| PATCH | `/api/orders/:id` | semua | Ambil/lepas job (`ambil`/`lepas`, BR-17), tunjuk teknisi (`id_teknisi`, **owner saja**), pengantar, dan `status_kerja` treatment selama `Proses` (staf: treatment miliknya); `{status:"Selesai"}` untuk menyelesaikan (**owner saja**, BR-16) |
| DELETE | `/api/orders/:id` | owner | Hapus order salah input (hanya status `Proses`; `Selesai` → 400). Baris Order + Detail_Order + Fee_Staf order itu dihapus |
| GET | `/api/orders/:id/nota` | semua | `{text, wa_url}` sesuai Lampiran B |
| POST | `/api/upload?order=&detail=` | semua | Body gambar (multipart) → simpan ke R2 → `{foto_key}` |
| GET | `/api/foto/:key` | semua | Stream foto dari R2 |
| GET / POST | `/api/expenses` | owner | Daftar / tambah pengeluaran |
| GET | `/api/fees/me?from=&to=` | semua | Fee & ongkir pengguna yang login |
| GET | `/api/reports?from=&to=` | owner | Ringkasan dashboard (F-11) |
| GET | `/api/reports/export?from=&to=` | owner | Data laporan (JSON) untuk sheet Ringkasan, Order, Pengeluaran, Fee; file `.xlsx` dibuat di browser (F-12) |
| GET / POST / PATCH | `/api/users`, `/api/users/:id` | owner | Kelola pengguna |

**Contoh `POST /api/orders`**

```json
{
  "id_pelanggan": "PLG-0042",
  "items": [
    { "id_layanan": "LAY-002", "jenis_barang": "Sneakers putih", "barang_ke": 1 },
    { "id_layanan": "LAY-012", "jenis_barang": "Sneakers putih", "barang_ke": 1 }
  ],
  "jenis_antar": "antar_berbayar",
  "ongkir": 10000,
  "id_pengantar": "USR-03",
  "metode_bayar": "QRIS"
}
```

Balasan `201`:

```json
{
  "id_order": "PTL-261119-003",
  "subtotal": 65000,
  "jenis_antar": "antar_berbayar",
  "ongkir": 10000,
  "total": 75000,
  "items": [
    { "id_detail": "PTL-261119-003-01", "id_barang": "PTL-261119-003-B1", "harga": 25000, "fee_teknisi": 7500 },
    { "id_detail": "PTL-261119-003-02", "id_barang": "PTL-261119-003-B1", "harga": 40000, "fee_teknisi": 12000 }
  ],
  "wa_url": "https://wa.me/62812xxxx?text=..."
}
```

`barang_ke` (opsional, bilangan bulat ≥ 1) mengelompokkan treatment ke satu barang; item tanpa `barang_ke` dianggap barang tersendiri. Foto diunggah **setelah** order tersimpan, per barang, memakai `id_detail` mana pun milik barang itu.

## 12. Halaman antarmuka

| Halaman | Peran | Isi utama |
| --- | --- | --- |
| Login | – | Username, password, tombol Masuk |
| Order (daftar) | semua | Tab Proses / Job tersedia / Job saya / Selesai / Antar-jemput saya, kolom cari, tombol **+ Order Baru** mengambang |
| Order Baru | semua | Pilih/tambah pelanggan → kartu barang (jenis barang, foto) berisi treatment (layanan) → jenis antar-jemput (ongkir & pengantar muncul hanya untuk luar area) → metode bayar → total → Simpan |
| Detail Order | semua | Info pelanggan, item + foto + status pengerjaan, tombol "Ambil job" / "Lepas job" dan "Tandai sudah dikerjakan" per treatment, dropdown teknisi (owner), total, tombol Kirim Nota WA, Tandai Selesai (owner) |
| Pengeluaran | owner | Form singkat + daftar pengeluaran |
| Fee Saya | semua | Total fee & ongkir periode ini + rincian |
| Dashboard | owner | Pemilih periode, kartu ringkas, grafik pendapatan harian, grafik pengeluaran per kategori, rekap fee per orang, layanan terlaris |
| Layanan | owner | Tabel layanan, harga, fee; tambah/ubah/nonaktifkan |
| Pengguna | owner | Tabel pengguna; tambah, nonaktifkan, reset password |

Navigasi: bottom navigation di HP (Order, Pengeluaran untuk owner, Fee Saya, Dashboard untuk owner, Menu), sidebar di laptop.

## 13. Jadwal

Mengikuti tahapan mata kuliah SIM.

| Minggu | Tahap | Target |
| --- | --- | --- |
| 3 | Perancangan | Diagram proses usulan, use case, ERD, rancangan UI & laporan, PRD ini |
| 4 | Prototipe | Semua fitur **P0** berjalan dan bisa didemokan dengan data uji |
| 5 | Penyempurnaan | Fitur **P1**, perbaikan bug, uji coba internal tim |
| 6 | Evaluasi & presentasi | Uji coba dengan owner & staf Patula, laporan akhir, video demo |

## 14. Pertanyaan terbuka (konfirmasi ke owner)

1. Apakah owner menerima **DP**? Jika ya, perlu kolom `dp` dan `sisa_bayar` di Order.
2. Kapan pembayaran dicatat: saat order masuk atau saat barang diambil? (Saat ini `metode_bayar` diisi saat input dan bisa diubah sebelum Selesai.)
3. Layanan **Tambahan 5/10/15** dipakai untuk apa? Apakah boleh berdiri sendiri atau harus menempel ke item lain?
4. Apakah gaji tetap staf (di luar fee) dicatat di Pengeluaran?
5. Batas **Zona 1 (gratis)**: bagaimana owner menetapkannya (radius dari titik tertentu, daftar kelurahan/kawasan, atau cara lain)?
6. Untuk **Zona 2**, estimasi harga ojol dihitung satu arah atau pulang-pergi (jemput + antar)? Apakah ada pembulatan?

**Sudah dijawab owner:** satu nota bisa berisi beberapa treatment yang dikerjakan orang berbeda (teknisi per item); ongkir hanya luar area, satu ongkir per nota, 100% untuk pengantar staf/owner; antar-jemput area UNNES gratis tanpa imbalan.

## 15. Panduan untuk agen AI / anggota tim saat coding

- Baca PRD ini sebelum menulis kode; aturan bisnis ada di §6 dan wajib diikuti.
- Semua hitungan uang dilakukan di `server/rules.js` dan dihitung ulang di backend, bukan di browser.
- Jangan pernah menaruh kredensial Google atau secret di kode frontend atau di repo; pakai Cloudflare secrets.
- Akses Google Sheets hanya lewat `server/sheets.js`; patuhi NFR-04 dan NFR-05.
- Uang = integer rupiah, format `Rp25.000` hanya di tampilan (`Intl.NumberFormat('id-ID')`).
- Setiap endpoint mengecek sesi dan peran lebih dulu.
- Teks antarmuka berbahasa Indonesia.
- Saat ragu, pilih solusi yang paling sederhana dan catat di bagian Pertanyaan terbuka.

---

## Lampiran A — Data awal sheet Layanan

Sumber: Master Treatment owner. Fee teknisi = 30% harga. Salah ketik "DEEO CLEAN TOPI" sudah dibetulkan.

| id_layanan | nama_layanan | harga | fee_teknisi |
| --- | --- | ---: | ---: |
| LAY-001 | Fast Clean | 20000 | 6000 |
| LAY-002 | Fast Clean White | 25000 | 7500 |
| LAY-003 | Deep Clean | 30000 | 9000 |
| LAY-004 | Deep Clean White | 35000 | 10500 |
| LAY-005 | Deep Clean Express | 45000 | 13500 |
| LAY-006 | Deep Clean Express White | 50000 | 15000 |
| LAY-007 | Deep Clean Flatshoes | 20000 | 6000 |
| LAY-008 | Deep Clean Bag Small | 20000 | 6000 |
| LAY-009 | Deep Clean Bag Big | 35000 | 10500 |
| LAY-010 | Deep Clean Topi | 20000 | 6000 |
| LAY-011 | Deep Clean Sandal | 20000 | 6000 |
| LAY-012 | Unyellowing | 40000 | 12000 |
| LAY-013 | Suede Treatment 30 | 30000 | 9000 |
| LAY-014 | Suede Treatment 50 | 50000 | 15000 |
| LAY-015 | Suede Treatment 80 | 80000 | 24000 |
| LAY-016 | Suede Treatment 100 | 100000 | 30000 |
| LAY-017 | Suede Treatment 120 | 120000 | 36000 |
| LAY-018 | Suede Treatment 150 | 150000 | 45000 |
| LAY-019 | Repaint 30 | 30000 | 9000 |
| LAY-020 | Repaint 50 | 50000 | 15000 |
| LAY-021 | Repaint 80 | 80000 | 24000 |
| LAY-022 | Repaint 100 | 100000 | 30000 |
| LAY-023 | Repaint 120 | 120000 | 36000 |
| LAY-024 | Repaint 150 | 150000 | 45000 |
| LAY-025 | Suede Re-Dye 50 | 50000 | 15000 |
| LAY-026 | Suede Re-Dye 80 | 80000 | 24000 |
| LAY-027 | Suede Re-Dye 100 | 100000 | 30000 |
| LAY-028 | Suede Re-Dye 150 | 150000 | 45000 |
| LAY-029 | Suede Re-Dye 180 | 180000 | 54000 |
| LAY-030 | Suede Re-Dye 200 | 200000 | 60000 |
| LAY-031 | Suede Re-Dye 250 | 250000 | 75000 |
| LAY-032 | Helm Treatment Half Face | 35000 | 10500 |
| LAY-033 | Helm Treatment Full Face | 55000 | 16500 |
| LAY-034 | Reglue Minor 30 | 30000 | 9000 |
| LAY-035 | Reglue Minor 50 | 50000 | 15000 |
| LAY-036 | Reglue Mayor 80 | 80000 | 24000 |
| LAY-037 | Dempul Minor 40 | 40000 | 12000 |
| LAY-038 | Dempul Minor 60 | 60000 | 18000 |
| LAY-039 | Dempul Minor 80 | 80000 | 24000 |
| LAY-040 | Tambahan 5 | 5000 | 1500 |
| LAY-041 | Tambahan 10 | 10000 | 3000 |
| LAY-042 | Tambahan 15 | 15000 | 4500 |

> Total 42 layanan. Semua kolom `aktif` diisi `TRUE`.

## Lampiran B — Template nota WhatsApp

```
*NOTA PATULA.CO*
No. Nota : PTL-261119-003
Tanggal  : 19/11/2026
Pelanggan: Budi

Rincian:
1. Fast Clean White – Sneakers putih
   Rp25.000
2. Unyellowing – Sneakers putih (sol)
   Rp40.000

Subtotal : Rp65.000
Antar-jemput: Luar area
Ongkir   : Rp10.000
*TOTAL   : Rp75.000*
Bayar    : QRIS

Status: Sedang diproses
Terima kasih telah mempercayakan barang Anda ke Patula.co 🙏
```

Variasi baris antar-jemput pada nota:

| `jenis_antar` | Baris di nota |
| --- | --- |
| `ambil_sendiri` | Baris "Antar-jemput" dan "Ongkir" dihilangkan |
| `antar_gratis` | `Antar-jemput: Area UNNES` dan `Ongkir   : GRATIS` |
| `antar_berbayar` | `Antar-jemput: Luar area` dan `Ongkir   : Rp10.000` |
