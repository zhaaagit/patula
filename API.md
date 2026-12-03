# API.md — Kontrak API Patula.co

Sumber: PRD §11. Dokumen ini adalah **kontrak antara backend (A1) dan frontend (A1 & A2)**. Bentuk JSON di sini sudah diikuti oleh `src/lib/api.js` dan data tiruan `src/lib/mock.js`. Kalau ada perubahan, A1 memperbarui dokumen ini dan mencatatnya di `NOTES-A2.md`.

## Konvensi umum

| Hal | Aturan |
| --- | --- |
| Base URL | `/api` (domain yang sama dengan frontend) |
| Format | JSON (`Content-Type: application/json`), kecuali upload (multipart) dan foto (biner) |
| Sesi | Cookie `HttpOnly` dikirim otomatis (`fetch(..., { credentials: 'include' })`). Semua endpoint butuh sesi kecuali `POST /api/login` |
| Uang | Integer rupiah: `25000`, bukan `"Rp25.000"`. Format tampilan memakai `formatRupiah()` dari `src/lib/format.js` |
| Tanggal | `YYYY-MM-DD` (WIB). Tanggal-jam: ISO 8601 `2026-11-19T14:30:00+07:00` |
| No. HP | Teks `628…` |
| Kosong | Kolom opsional yang kosong bernilai `null` (ID) atau `""` (teks/tanggal), lihat contoh |
| Periode `from`/`to` | Inklusif, format `YYYY-MM-DD`. Jika tidak diisi → bulan ini (WIB), kecuali disebut lain |

### Kode status & error

Semua error berbentuk `{ "error": "pesan berbahasa Indonesia" }` (boleh ada kolom tambahan).

| Status | Arti |
| --- | --- |
| 200 / 201 | Berhasil / data baru dibuat |
| 400 | Validasi gagal, mis. `{ "error": "Ongkir wajib lebih dari 0" }` |
| 401 | Belum login / sesi kedaluwarsa / pengguna nonaktif → frontend arahkan ke `/login` |
| 403 | Peran tidak berhak, mis. staf membuka laporan |
| 404 | Data atau endpoint tidak ada |
| 409 | Data bentrok (no. HP pelanggan atau username sudah ada) |
| 500 | Kesalahan server, mis. kuota Google Sheets habis setelah retry |
| 501 | Endpoint belum dibuat (selama pengembangan) |

Di frontend, `api.js` melempar `ApiError` dengan `status`, `message` (= `error`), dan `data` (isi JSON lengkap).

### Mode mock

`VITE_MOCK=1 npm run dev` (atau `npm run dev:mock`) membuat semua fungsi `api.js` memakai data tiruan di memori. Default login sebagai owner. Ganti peran dari konsol browser:

```js
localStorage.setItem('patula_mock_user', 'USR-02') // staf Dimas
localStorage.setItem('patula_mock_user', 'USR-01') // owner
localStorage.setItem('patula_mock_user', 'none')   // belum login → 401
```

### Daftar fungsi `src/lib/api.js`

| Fungsi | Endpoint |
| --- | --- |
| `login(username, password)` | `POST /api/login` |
| `logout()` | `POST /api/logout` |
| `getMe()` | `GET /api/me` |
| `getServices({ all })` | `GET /api/services` |
| `createService(data)` / `updateService(id, data)` | `POST /api/services` / `PATCH /api/services/:id` |
| `searchCustomers(q)` / `createCustomer(data)` | `GET` / `POST /api/customers` |
| `getOrders(filter)` / `getOrder(id)` | `GET /api/orders` / `GET /api/orders/:id` |
| `createOrder(data)` / `updateOrder(id, data)` / `deleteOrder(id)` | `POST` / `PATCH` / `DELETE /api/orders/:id` |
| `getNota(id)` | `GET /api/orders/:id/nota` |
| `uploadFoto(idOrder, idDetail, file)` | `POST /api/upload` |
| `fotoUrl(foto_key)` | URL `GET /api/foto/:key` untuk `<img src>` |
| `getExpenses(filter)` / `createExpense(data)` | `GET` / `POST /api/expenses` (owner) |
| `getMyFees(filter)` | `GET /api/fees/me` |
| `getReports(filter)` | `GET /api/reports` |
| `getReportExport(filter)` | `GET /api/reports/export` (dipakai oleh `exportReport()` di `src/lib/exportXlsx.js`, Tahap 8) |
| `getStaff()` | `GET /api/staff` |
| `getUsers()` / `createUser(data)` / `updateUser(id, data)` | `/api/users` |

---

## 1. Auth

### POST `/api/login` · tanpa sesi

Request:
```json
{ "username": "dimas", "password": "rahasia123" }
```
Balasan `200` (+ header `Set-Cookie: patula_session=…; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`):
```json
{ "id_pengguna": "USR-02", "nama": "Dimas", "peran": "staf" }
```
Error: `400` username/password kosong; `401` `{ "error": "Username atau password salah" }` (juga untuk pengguna nonaktif).

### POST `/api/logout` · semua
Tanpa body. Balasan `200` `{ "ok": true }` dan cookie dihapus.

### GET `/api/me` · semua
```json
{ "id_pengguna": "USR-01", "nama": "Rina (Owner)", "username": "owner", "peran": "owner", "no_hp": "6281234500001" }
```
Error: `401` jika belum login.

---

## 2. Layanan

Objek layanan:
```json
{ "id_layanan": "LAY-002", "nama_layanan": "Fast Clean White", "harga": 25000, "fee_teknisi": 7500, "aktif": true }
```

### GET `/api/services` · semua
Query: `all=1` (owner saja) untuk menyertakan layanan nonaktif. Staf yang mengirim `all=1` tetap hanya mendapat yang aktif.

Balasan `200`:
```json
{
  "services": [
    { "id_layanan": "LAY-001", "nama_layanan": "Fast Clean", "harga": 20000, "fee_teknisi": 6000, "aktif": true },
    { "id_layanan": "LAY-002", "nama_layanan": "Fast Clean White", "harga": 25000, "fee_teknisi": 7500, "aktif": true }
  ]
}
```
Urutan: `id_layanan` naik.

### POST `/api/services` · owner
Request (`fee_teknisi` opsional → otomatis 30% harga dibulatkan ke ratusan terdekat; `aktif` opsional, default `true`):
```json
{ "nama_layanan": "Deep Clean Kids", "harga": 25000 }
```
Balasan `201`:
```json
{ "id_layanan": "LAY-043", "nama_layanan": "Deep Clean Kids", "harga": 25000, "fee_teknisi": 7500, "aktif": true }
```
Error: `400` nama kosong / harga bukan integer > 0 / fee bukan integer ≥ 0 / fee lebih besar dari harga; `403` staf; `409` `{ "error": "Nama layanan sudah dipakai" }` (dibandingkan tanpa beda huruf besar/kecil, termasuk layanan nonaktif).

### PATCH `/api/services/:id` · owner
Kirim hanya kolom yang diubah (`nama_layanan`, `harga`, `fee_teknisi`, `aktif`). Mengubah `harga` **tidak** otomatis mengubah `fee_teknisi`; kirim keduanya jika perlu. Nonaktifkan = `{ "aktif": false }` (tidak ada hapus permanen).
```json
{ "harga": 27000, "fee_teknisi": 8100 }
```
Balasan `200`: objek layanan terbaru. Fee tidak boleh melebihi harga (dicek terhadap nilai gabungan, jadi menurunkan harga di bawah fee lama butuh fee baru). Error: `400`, `403`, `404`, `409` (nama dobel, seperti POST).

---

## 3. Pelanggan

Objek pelanggan:
```json
{ "id_pelanggan": "PLG-0042", "nama": "Budi", "no_hp": "6281211110001", "alamat": "Jl. Taman Siswa No. 5", "dibuat_pada": "2026-11-19T10:00:00+07:00" }
```

### GET `/api/customers?q=` · semua
`q` minimal 2 karakter; dicari di `nama` (tanpa beda huruf besar/kecil) dan `no_hp` (input `0812…`/`+62812…` dinormalisasi dulu). Maks 20 hasil.
```json
{ "customers": [ { "id_pelanggan": "PLG-0042", "nama": "Budi", "no_hp": "6281211110001", "alamat": "", "dibuat_pada": "2026-11-19T10:00:00+07:00" } ] }
```
Error: `400` `{ "error": "Kata kunci minimal 2 karakter" }`.

### POST `/api/customers` · semua
```json
{ "nama": "Budi", "no_hp": "0812-1111-0001", "alamat": "" }
```
Balasan `201`: objek pelanggan (no. HP sudah `628…`).

Error `409` jika no. HP sudah terdaftar; frontend menawarkan pelanggan lama:
```json
{
  "error": "No. HP sudah terdaftar",
  "existing": { "id_pelanggan": "PLG-0042", "nama": "Budi", "no_hp": "6281211110001", "alamat": "", "dibuat_pada": "2026-11-19T10:00:00+07:00" }
}
```
Error `400`: nama kosong / no. HP tidak valid.

---

## 4. Order

`jenis_antar`: `ambil_sendiri` | `antar_gratis` | `antar_berbayar`. `status`: `Proses` | `Selesai`. `metode_bayar`: `Cash` | `QRIS`. `status_kerja` per item (BR-16): `Belum` | `Sudah` (sel kosong di sheet dibaca `Belum`). Daftar order menyertakan `jumlah_sudah` = jumlah treatment berstatus `Sudah`, `jumlah_tersedia` = treatment yang belum diambil teknisi, dan `jumlah_job_saya` = treatment milik pengguna login yang belum `Sudah` (BR-17).

### GET `/api/orders` · semua
Query (semua opsional): `status=Proses|Selesai` (kosong = semua), `from`, `to` (difilter pada `tanggal_masuk`; tanpa default = semua tanggal), `q` (no. nota / nama pelanggan / no. HP), `pengantar=me` (order dengan `id_pengantar` = pengguna login, untuk tab "Antar-jemput saya"), `job=tersedia|saya` (BR-17, hanya order `Proses`: `tersedia` = ada treatment tanpa teknisi; `saya` = ada treatment milik pengguna login yang belum `Sudah`; nilai lain `400`). Urutan: terbaru di atas.

```json
{
  "orders": [
    {
      "id_order": "PTL-261119-003",
      "tanggal_masuk": "2026-11-19",
      "id_pelanggan": "PLG-0042",
      "id_penginput": "USR-02",
      "id_pengantar": "USR-03",
      "nama_pengantar": "Sari",
      "jenis_antar": "antar_berbayar",
      "subtotal": 65000,
      "ongkir": 10000,
      "total": 75000,
      "metode_bayar": "QRIS",
      "status": "Proses",
      "tanggal_selesai": "",
      "dibuat_pada": "2026-11-19T09:15:00+07:00",
      "pelanggan": { "id_pelanggan": "PLG-0042", "nama": "Budi", "no_hp": "6281211110001" },
      "jumlah_item": 2,
      "jumlah_sudah": 1,
      "jumlah_tersedia": 1,
      "jumlah_job_saya": 0,
      "ringkasan_item": "Fast Clean White, Unyellowing"
    }
  ]
}
```

### GET `/api/orders/:id` · semua
```json
{
  "id_order": "PTL-261119-003",
  "tanggal_masuk": "2026-11-19",
  "id_pelanggan": "PLG-0042",
  "id_penginput": "USR-02",
  "nama_penginput": "Dimas",
  "id_pengantar": "USR-03",
  "nama_pengantar": "Sari",
  "jenis_antar": "antar_berbayar",
  "subtotal": 65000,
  "ongkir": 10000,
  "total": 75000,
  "metode_bayar": "QRIS",
  "status": "Proses",
  "tanggal_selesai": "",
  "dibuat_pada": "2026-11-19T09:15:00+07:00",
  "pelanggan": { "id_pelanggan": "PLG-0042", "nama": "Budi", "no_hp": "6281211110001", "alamat": "Jl. Taman Siswa No. 5", "dibuat_pada": "2026-11-01T10:00:00+07:00" },
  "items": [
    {
      "id_detail": "PTL-261119-003-01",
      "id_order": "PTL-261119-003",
      "id_layanan": "LAY-002",
      "nama_layanan": "Fast Clean White",
      "id_teknisi": "USR-02",
      "nama_teknisi": "Dimas",
      "id_barang": "PTL-261119-003-B1",
      "jenis_barang": "Sneakers putih",
      "harga": 25000,
      "fee_teknisi": 7500,
      "foto_key": "orders/PTL-261119-003/PTL-261119-003-01.jpg",
      "status_kerja": "Sudah"
    },
    {
      "id_detail": "PTL-261119-003-02",
      "id_order": "PTL-261119-003",
      "id_layanan": "LAY-012",
      "nama_layanan": "Unyellowing",
      "id_teknisi": null,
      "nama_teknisi": null,
      "id_barang": "PTL-261119-003-B1",
      "jenis_barang": "Sneakers putih",
      "harga": 40000,
      "fee_teknisi": 12000,
      "foto_key": "",
      "status_kerja": "Belum"
    }
  ]
}
```
**Visibilitas fee (BR-11, BR-17):** untuk **staf**, `fee_teknisi` pada item hanya ada jika `id_teknisi` item = pengguna login **atau item belum diambil siapa pun** (agar teknisi bisa menimbang job); pada item milik orang lain kuncinya **tidak dikirim**. Owner menerima semua. Aturan sama berlaku untuk balasan `PATCH` dan `201` dari `POST`. UI jangan bergantung pada `fee_teknisi` untuk item orang lain.

Foto ditampilkan dengan `<img src={fotoUrl(item.foto_key)}>` (null jika `foto_key` kosong). **Foto milik barang (BR-15):** hanya treatment pertama tiap `id_barang` yang punya `foto_key`; baris lain kosong. UI mengelompokkan item per `id_barang` dan mengambil foto dari baris yang terisi. Baris lama tanpa `id_barang` dibaca sebagai barang tersendiri (`id_barang` = `id_detail`).

### POST `/api/orders` · semua
Request (contoh PRD §11):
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
Aturan (PRD §6.1, divalidasi di backend):

| `jenis_antar` | `ongkir` | `id_pengantar` |
| --- | --- | --- |
| `ambil_sendiri` | harus `0` | harus `null` |
| `antar_gratis` | harus `0` | wajib |
| `antar_berbayar` | wajib integer > 0 | wajib |

Harga dan fee **tidak dikirim** dari browser; backend menyalinnya dari sheet Layanan. **Teknisi tidak diisi saat input (BR-17):** semua treatment tersimpan tanpa teknisi; `id_teknisi` boleh dihilangkan atau `null`/`""`, nilai lain `400`.

**Barang & treatment (BR-15):** satu item = satu treatment. `barang_ke` (opsional, integer ≥ 1) mengelompokkan treatment yang dikerjakan pada barang yang sama; backend menomori ulang 1..N menurut kemunculan dan mengisi `id_barang` (`{id_order}-B{N}`). `jenis_barang` harus sama dalam satu `barang_ke`, kalau tidak `400`. Item tanpa `barang_ke` = barang tersendiri.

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
  "wa_url": "https://wa.me/6281211110001?text=%2ANOTA%20PATULA.CO%2A%0ANo.%20Nota%20%3A%20PTL-261119-003..."
}
```
Error `400`: tidak ada item, pelanggan/layanan/pengantar tidak valid, `id_teknisi` diisi, layanan nonaktif, aturan tabel di atas dilanggar, metode bayar bukan Cash/QRIS.

Setelah `201`, unggah foto per item memakai `id_detail` (lihat §5).

### PATCH `/api/orders/:id` · semua (dengan batasan)
Kirim hanya yang diubah. Bentuknya:

**a. Ambil / lepas job** (BR-17, staf & owner, selama `Proses`). Teknisi = akun yang login; browser tidak mengirim id teknisi:
```json
{ "items": [ { "id_detail": "PTL-261119-003-02", "ambil": true } ] }
{ "items": [ { "id_detail": "PTL-261119-003-02", "lepas": true } ] }
```
`ambil`: `409 { "error": "Job sudah diambil Dimas" }` jika treatment sudah milik orang lain; mengambil job sendiri lagi tidak mengubah apa pun. `lepas`: hanya job milik sendiri (`403`), dan hanya selama `Belum` (`400`, batalkan tanda dulu). Boleh digabung dengan `status_kerja` di elemen yang sama (`{ "ambil": true, "status_kerja": "Sudah" }`).

**b. Tunjuk / pindahkan teknisi, isi pengantar & metode** (`id_teknisi` **owner saja**, staf `403`; `id_pengantar`/`metode_bayar` staf & owner):
```json
{
  "items": [ { "id_detail": "PTL-261119-003-02", "id_teknisi": "USR-03" } ],
  "id_pengantar": "USR-03",
  "metode_bayar": "Cash"
}
```
`id_teknisi: null` mengosongkan (job kembali tersedia). Setiap elemen `items` berisi `id_detail` plus **salah satu** dari `ambil` / `lepas` / `id_teknisi` (lebih dari satu → `400`), dan/atau `status_kerja`. Pergantian teknisi dengan cara apa pun otomatis mengembalikan `status_kerja` treatment itu ke `Belum`.

**c. Tandai treatment sudah dikerjakan / kerjakan ulang** (BR-16; staf hanya untuk treatment yang `id_teknisi`-nya dirinya, owner untuk semua):
```json
{ "items": [ { "id_detail": "PTL-261119-003-01", "status_kerja": "Sudah" } ] }
```
`"Belum"` membatalkan tanda (staf) atau mengembalikan untuk dikerjakan ulang setelah QA (owner). `400` jika nilai bukan `Belum`/`Sudah` atau menandai `Sudah` pada treatment tanpa teknisi; `403` jika staf mengubah treatment orang lain.

**d. Tandai Selesai** (owner saja, setelah QA; boleh digabung dengan `items` di request yang sama):
```json
{ "status": "Selesai" }
```
Staf → `403`. Backend menolak `400` jika masih ada item tanpa teknisi atau treatment yang belum `Sudah`, mengisi `tanggal_selesai` = hari ini (WIB), dan menulis baris Fee_Staf (BR-08).

**e. Batalkan Selesai** (owner saja):
```json
{ "status": "Proses" }
```
`tanggal_selesai` dikosongkan dan baris Fee_Staf order itu dihapus.

Balasan `200`: objek order lengkap seperti `GET /api/orders/:id`.
Error: `400` validasi; `403` staf menyelesaikan order, mengubah order `Selesai`, membatalkan Selesai, mengirim `id_teknisi`, melepas job orang lain, atau mengubah `status_kerja` treatment orang lain; `404`; `409` job sudah diambil orang lain.

### DELETE `/api/orders/:id` · owner
Menghapus order yang salah input. Tanpa body.

```json
{ "ok": true, "id_order": "PTL-261119-003" }
```

Yang dihapus dalam **satu** tulis: baris `Order`, semua baris `Detail_Order` order itu, dan semua baris `Fee_Staf` order itu. Foto di R2 dihapus setelahnya (best-effort; kegagalan hapus foto tidak membatalkan penghapusan order).

Error:
- `400 { "error": "Batalkan status Selesai dulu sebelum menghapus order" }` — order `Selesai` harus dibatalkan lewat `PATCH { "status": "Proses" }` lebih dulu, supaya angka laporan historis tidak berubah tanpa sengaja.
- `403` staf; `404` order tidak ada.

**Nomor nota:** `nextId` memakai nomor terbesar yang masih ada + 1, jadi menghapus order di tengah hari tidak membuat nomor berikutnya bentrok. Namun bila order **terakhir** hari itu dihapus, nomornya bisa dipakai lagi oleh order baru (tidak ada baris yang menyimpan nomor terpakai). Karena itu nota lama yang sudah dikirim ke pelanggan sebaiknya tidak dihapus.

### GET `/api/orders/:id/nota` · semua
```json
{
  "text": "*NOTA PATULA.CO*\nNo. Nota : PTL-261119-003\nTanggal  : 19/11/2026\nPelanggan: Budi\n\nRincian:\n1. Fast Clean White – Sneakers putih\n   Rp25.000\n2. Unyellowing – Sneakers putih (sol)\n   Rp40.000\n\nSubtotal : Rp65.000\nAntar-jemput: Luar area\nOngkir   : Rp10.000\n*TOTAL   : Rp75.000*\nBayar    : QRIS\n\nStatus: Sedang diproses\nTerima kasih telah mempercayakan barang Anda ke Patula.co 🙏",
  "wa_url": "https://wa.me/6281211110001?text=..."
}
```
Format teks: PRD Lampiran B. Buka `wa_url` di tab baru (`window.open(wa_url, '_blank')`).

---

## 5. Foto

### POST `/api/upload?order=&detail=` · semua
Body `multipart/form-data`, field `file` (gambar hasil kompres di browser: sisi terpanjang ≤ 1280 px, JPEG ±0,8). `detail` boleh id treatment mana pun milik barang itu; foto selalu disimpan di treatment pertama barang tersebut. Ditolak `400` jika bukan JPG/PNG/WEBP, > 1 MB, atau `detail` bukan milik `order`. Isi file dicek dari byte awalnya (bukan hanya `Content-Type`). Staf tidak bisa mengunggah ke order berstatus Selesai (`403`); owner bisa. Mengunggah ulang menimpa foto lama.

Balasan `200`:
```json
{ "foto_key": "orders/PTL-261119-003/PTL-261119-003-01.jpg", "id_detail": "PTL-261119-003-01" }
```
`id_detail` = baris yang menyimpan `foto_key` (treatment pertama barang).

### GET `/api/foto/:key` · semua
Contoh: `GET /api/foto/orders/PTL-261119-003/PTL-261119-003-01.jpg`. Balasan biner gambar dengan `Content-Type` sesuai dan `Cache-Control: private`. Error: `401` tanpa login, `404` tidak ada. Bucket R2 tidak publik.

---

## 6. Pengeluaran

Kategori tetap (F-09): `Bahan & sabun`, `Peralatan`, `Listrik & air`, `Sewa`, `Gaji`, `Transport`, `Lain-lain`.

### GET `/api/expenses?from=&to=` · owner
Owner mendapat semua pengeluaran (menu ini khusus owner). Default periode bulan ini. Urutan: tanggal terbaru di atas.
```json
{
  "from": "2026-11-01",
  "to": "2026-11-30",
  "kategori": ["Bahan & sabun", "Peralatan", "Listrik & air", "Sewa", "Gaji", "Transport", "Lain-lain"],
  "expenses": [
    {
      "id_pengeluaran": "EXP-261119-001",
      "tanggal": "2026-11-19",
      "kategori": "Bahan & sabun",
      "nominal": 85000,
      "keterangan": "Sabun cuci sepatu 2 botol",
      "id_pencatat": "USR-02",
      "nama_pencatat": "Dimas",
      "dibuat_pada": "2026-11-19T16:00:00+07:00"
    }
  ]
}
```

### POST `/api/expenses` · owner
`tanggal` opsional (default hari ini WIB); `keterangan` opsional.
```json
{ "tanggal": "2026-11-19", "kategori": "Bahan & sabun", "nominal": 85000, "keterangan": "Sabun cuci sepatu 2 botol" }
```
Balasan `201`: objek pengeluaran (bentuk sama dengan item di daftar). Error `400`: kategori di luar daftar, nominal bukan integer > 0, tanggal tidak valid; `403` staf.

---

## 7. Fee & ongkir saya

### GET `/api/fees/me?from=&to=` · semua
Hanya data pengguna yang login. Default bulan ini (WIB). Tanggal = `tanggal_selesai` order.
```json
{
  "from": "2026-11-01",
  "to": "2026-11-30",
  "total_fee": 19500,
  "total_ongkir": 10000,
  "total": 29500,
  "rincian": [
    { "id_fee": "FEE-PTL-261119-003-02", "id_order": "PTL-261119-003", "jenis": "fee", "nominal": 12000, "tanggal": "2026-11-21" },
    { "id_fee": "FEE-PTL-261119-003-03", "id_order": "PTL-261119-003", "jenis": "ongkir", "nominal": 10000, "tanggal": "2026-11-21" }
  ]
}
```

---

## 8. Laporan (owner)

### GET `/api/reports?from=&to=` · owner
Default bulan ini. Dihitung dari satu `batchGet`, di-cache ≤ 5 menit.

- Pendapatan, fee, dan order Selesai memakai `tanggal_selesai` dalam periode (BR-09).
- `laba_bersih = pendapatan − total_fee − total_pengeluaran` (BR-10; ongkir **bukan** pendapatan).
- `order_proses` = jumlah order berstatus Proses saat ini (tidak bergantung periode).
- `jenis_antar` = jumlah order dengan `tanggal_masuk` dalam periode, per jenis.
- `pendapatan_harian` berisi setiap tanggal dalam periode (nilai 0 jika kosong) agar grafik garis rapat.
- `layanan_terlaris` = 5 teratas berdasarkan jumlah item pada order Selesai.

```json
{
  "from": "2026-11-01",
  "to": "2026-11-30",
  "ringkasan": {
    "order_selesai": 4,
    "pendapatan": 225000,
    "total_ongkir": 25000,
    "total_fee": 67500,
    "total_pengeluaran": 300000,
    "laba_bersih": -142500,
    "order_proses": 2
  },
  "pendapatan_harian": [
    { "tanggal": "2026-11-01", "pendapatan": 0 },
    { "tanggal": "2026-11-02", "pendapatan": 65000 }
  ],
  "pengeluaran_kategori": [
    { "kategori": "Listrik & air", "nominal": 150000 },
    { "kategori": "Bahan & sabun", "nominal": 85000 }
  ],
  "rekap_staf": [
    { "id_pengguna": "USR-02", "nama": "Dimas", "fee": 34500, "ongkir": 0 },
    { "id_pengguna": "USR-03", "nama": "Sari", "fee": 27000, "ongkir": 10000 }
  ],
  "layanan_terlaris": [
    { "id_layanan": "LAY-002", "nama_layanan": "Fast Clean White", "jumlah": 3, "pendapatan": 75000 }
  ],
  "jenis_antar": { "ambil_sendiri": 2, "antar_gratis": 2, "antar_berbayar": 2 }
}
```
Error: `403` staf.

### GET `/api/reports/export?from=&to=` · owner
Mengembalikan **JSON, bukan file** (CLAUDE.md aturan 11, tidak di-cache). File `.xlsx` dibuat di browser oleh `exportReport(from, to)` di `src/lib/exportXlsx.js` (Tahap 8), yang memuat SheetJS secara dinamis. Setiap sheet = array objek; kunci = judul kolom; uang = angka murni.

```json
{
  "periode": { "from": "2026-11-01", "to": "2026-11-30" },
  "sheets": {
    "Ringkasan": [
      { "Keterangan": "Jumlah order selesai", "Nilai": 4 },
      { "Keterangan": "Pendapatan", "Nilai": 225000 },
      { "Keterangan": "Total ongkir", "Nilai": 25000 },
      { "Keterangan": "Total fee teknisi", "Nilai": 67500 },
      { "Keterangan": "Total pengeluaran", "Nilai": 300000 },
      { "Keterangan": "Laba bersih", "Nilai": -142500 },
      { "Keterangan": "Order masih proses", "Nilai": 2 },
      { "Keterangan": "Ambil sendiri", "Nilai": 2 },
      { "Keterangan": "Antar-jemput gratis", "Nilai": 2 },
      { "Keterangan": "Antar-jemput berbayar", "Nilai": 2 }
    ],
    "Order": [
      {
        "No. Nota": "PTL-261119-003", "Tanggal Masuk": "2026-11-19", "Tanggal Selesai": "2026-11-21",
        "Pelanggan": "Budi", "Jumlah Item": 2, "Jenis Antar": "antar_berbayar",
        "Subtotal": 65000, "Ongkir": 10000, "Total": 75000, "Metode Bayar": "QRIS", "Pengantar": "Sari"
      }
    ],
    "Pengeluaran": [
      { "ID Pengeluaran": "EXP-261119-001", "Tanggal": "2026-11-19", "Kategori": "Bahan & sabun", "Nominal": 85000, "Keterangan": "Sabun cuci sepatu 2 botol", "Pencatat": "Dimas" }
    ],
    "Fee": [
      { "ID Fee": "FEE-PTL-261119-003-01", "No. Nota": "PTL-261119-003", "Nama": "Dimas", "Jenis": "fee", "Nominal": 7500, "Tanggal": "2026-11-21" }
    ]
  }
}
```
Sheet Order hanya berisi order Selesai dengan `tanggal_selesai` dalam periode (urut tanggal selesai naik); Pengeluaran dan Fee diurut tanggal naik. Error: `400` periode tidak valid (format, `from` > `to`, atau lebih dari 366 hari); `403` staf.

Di browser: `exportReport(from, to)` dari `src/lib/exportXlsx.js` mengunduh `Laporan-Patula-{from}_{to}.xlsx` (4 sheet, kolom uang berformat `#,##0`).

---

## 9. Pengguna

### GET `/api/staff` · semua
Pengguna **aktif** untuk dropdown pengantar dan dropdown teknisi milik owner (staf tidak boleh memanggil `/api/users`). Tanpa no. HP.
```json
{ "staff": [ { "id_pengguna": "USR-02", "nama": "Dimas", "peran": "staf" } ] }
```

## 9b. Kelola pengguna (owner)

Objek pengguna (`password_hash` **tidak pernah** dikirim):
```json
{ "id_pengguna": "USR-02", "nama": "Dimas", "username": "dimas", "peran": "staf", "no_hp": "6281234500002", "aktif": true }
```

### GET `/api/users` · owner
```json
{ "users": [ { "id_pengguna": "USR-01", "nama": "Rina (Owner)", "username": "owner", "peran": "owner", "no_hp": "6281234500001", "aktif": true } ] }
```

### POST `/api/users` · owner
```json
{ "nama": "Andi", "username": "andi", "password": "awal12345", "peran": "staf", "no_hp": "081234500004" }
```
`username`: 3–30 karakter huruf kecil/angka/titik/garis bawah. `password` ≥ 8 karakter. `no_hp` opsional.
Balasan `201`: objek pengguna. Error: `400` validasi, `409` username sudah dipakai.

### PATCH `/api/users/:id` · owner
Kirim hanya yang diubah:
```json
{ "aktif": false }
```
```json
{ "password": "passwordBaru1" }
```
```json
{ "nama": "Andi Saputra", "peran": "owner", "no_hp": "081234500004" }
```
Balasan `200`: objek pengguna. Error: `400` jika perubahan membuat tidak ada owner aktif (`{ "error": "Minimal harus ada satu owner aktif" }`), validasi gagal; `404`.
