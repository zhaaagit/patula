# Jobdesk A1 (Backend & Integrator) — Prompt Bertahap untuk Claude Code

**Cara pakai**
1. Taruh `PRD.md` dan `CLAUDE.md` di root repo.
2. Jalankan satu prompt per sesi. Setelah selesai, cek hasilnya, commit, lalu ketik `/clear` sebelum prompt berikutnya.
3. Jangan lanjut ke tahap berikutnya sebelum poin **Selesai jika** terpenuhi.
4. Tahap 1 harus selesai lebih dulu, karena A2 baru bisa mulai setelah kontrak API tersedia.

**Urutan:** 1 Kontrak → 2 Sheets → 3 Rules → 4 Auth → 5 Master → 6 Order → 7 Foto → 8 Laporan → 9 Shell UI → 10 Halaman Order → 11 Deploy → 12 Uji akhir

---

## Tahap 1 — Kerangka proyek & kontrak API (prioritas, untuk A2)

```
Baca PRD.md (§9, §11, §12) dan CLAUDE.md.

Buat kerangka proyek sesuai struktur folder PRD §9:
- Vite + React 18, React Router, Tailwind CSS, Recharts, Vitest.
- functions/api/[[path]].js berisi router kosong yang membalas 501 untuk endpoint yang belum dibuat.
- wrangler.toml dengan binding R2 `FOTO`; .dev.vars.example berisi nama variabel PRD §9 (tanpa nilai); .gitignore memuat .dev.vars dan node_modules.
- Script npm: dev, build, test, seed.

Lalu buat kontrak API untuk A2:
1. API.md: semua endpoint PRD §11 beserta contoh request dan response JSON lengkap (termasuk /api/reports, /api/expenses, /api/fees/me, /api/services). Untuk /api/reports/export, ikuti aturan 11 CLAUDE.md: balasannya JSON, file .xlsx dibuat di browser.
2. src/lib/api.js: satu fungsi per endpoint (mis. getServices, createOrder, getReports). Gunakan fetch dengan credentials: 'include'. Jika import.meta.env.VITE_MOCK === '1', fungsi mengembalikan data mock realistis dari src/lib/mock.js (pakai nama layanan Lampiran A dan format ID PRD §10).
3. src/lib/format.js: formatRupiah dan formatTanggal (id-ID, Asia/Jakarta).

Jangan membuat halaman apa pun dulu.
```
**Selesai jika:** `npm run build` lolos, `API.md` mencakup semua endpoint §11, dan `VITE_MOCK=1 npm run dev` membuat fungsi di `api.js` mengembalikan data mock. Kirim `API.md` ke A2.

---

## Tahap 2 — Koneksi Google Sheets + seed data

```
Baca PRD §8 (NFR-03 s.d. NFR-05, NFR-08), §9, §10, Lampiran A, dan CLAUDE.md.

Buat server/sheets.js (hanya fetch + Web Crypto, tanpa library Google):
- getAccessToken(env): JWT RS256 dari GOOGLE_SA_EMAIL + GOOGLE_SA_PRIVATE_KEY (PEM → importKey pkcs8), scope spreadsheets, token di-cache di memori sampai 1 menit sebelum kedaluwarsa.
- batchGet(env, sheetNames[]): satu panggilan values:batchGet, mengembalikan { NamaSheet: [objek per baris berdasarkan header] }.
- appendRows(env, sheetName, rows[]) dan batchUpdate(env, data[]): baris berupa objek → diurutkan sesuai header.
- batchWrite(env, { append: {...}, update: [...] }) untuk menulis beberapa sheet sekaligus dengan jumlah request seminimal mungkin.
- Retry 429/5xx maks 3× (1 s, 2 s, 4 s). Error lain dilempar dengan pesan jelas.
- Angka dibaca sebagai Number, TRUE/FALSE sebagai boolean.

Buat scripts/seed.js (dijalankan dengan Node, membaca .dev.vars):
- Membuat 7 sheet dengan header persis PRD §10 jika belum ada.
- Mengisi Layanan dengan 42 baris Lampiran A (aktif = TRUE).
- Membuat akun owner USR-01 dan staf USR-02, USR-03 (password dari argumen CLI), memakai hash dari server/auth.js (buat fungsi hashPassword di sana sekarang).
- Aman dijalankan ulang (tidak menduplikasi data).
```
**Selesai jika:** `npm run seed` membuat 7 sheet dengan header benar dan 42 layanan, dan skrip tes kecil `batchGet(['Layanan','Pengguna'])` mengembalikan data dalam satu request.

---

## Tahap 3 — Aturan bisnis (rules.js) + unit test

```
Baca PRD §6 (semua BR dan tabel §6.1), §10 (format ID), Lampiran B, dan CLAUDE.md.

Buat server/rules.js sebagai fungsi murni (tanpa I/O):
- nowJakarta(), todayJakarta(), toIsoJakarta(date) → format NFR-08 dengan +07:00.
- normalizePhone(input) → '628…' dari 08…, +62…, 62…, 8…; null jika tidak valid.
- feeDefault(harga) → 30% dibulatkan ke ratusan terdekat.
- validateDelivery({jenis_antar, ongkir, id_pengantar}) sesuai tabel §6.1 (mengembalikan pesan error atau null).
- calcOrder(items, layananMap, delivery) → salin harga & fee dari Layanan (BR-04), hitung subtotal, ongkir, total.
- buildFeeRows(order, details) → baris Fee_Staf sesuai BR-08 (satu baris fee per teknisi, satu baris ongkir jika ongkir > 0).
- calcSummary(data, from, to) → semua angka F-11: pendapatan per tanggal_selesai (BR-09), laba bersih BR-10 (ongkir bukan pendapatan), pengeluaran per kategori, pendapatan per hari, rekap fee/ongkir per orang, 5 layanan terlaris, rekap jenis_antar, jumlah order Proses.
- nextId(prefix, existingIds, tanggal) untuk PTL-YYMMDD-NNN, EXP-YYMMDD-NNN, PLG-NNNN, dan seterusnya.
- buildNotaText(order, details, pelanggan, layananMap) → persis Lampiran B, termasuk 3 variasi baris antar-jemput; buildWaUrl(no_hp, text).
- Konstanta AREA_GRATIS_KETERANGAN = '' (diisi setelah owner memutuskan).

Tulis tests/rules.test.js dengan Vitest. Minimal: contoh order PRD §11 (subtotal 65000, total 75000), ongkir > 0 pada antar_gratis ditolak, ambil_sendiri dengan pengantar ditolak, satu nota 2 teknisi → 2 baris fee + 1 baris ongkir, laba = subtotal − fee − pengeluaran, normalisasi 4 format no. HP, tanggal tepat di pergantian hari WIB, nota sama persis dengan Lampiran B.
```
**Selesai jika:** `npm test` lolos semua dan contoh dari PRD §11 + Lampiran B cocok sampai ke karakter.

---

## Tahap 4 — Login, sesi, hak akses, kelola pengguna

```
Baca PRD §4, F-01, F-13, §11 (login, logout, me, users), NFR-06, dan CLAUDE.md.

Lengkapi server/auth.js:
- hashPassword / verifyPassword (PBKDF2-SHA256, 100.000 iterasi, format pada CLAUDE.md, perbandingan waktu-konstan).
- signSession / verifySession: token HMAC-SHA256 berisi id_pengguna, peran, exp (7 hari) memakai SESSION_SECRET.
- Cookie HttpOnly, Secure, SameSite=Lax, Path=/.

Di router functions/api/[[path]].js buat pola middleware: parse sesi → requireAuth → requireRole('owner'). Pengguna yang aktif = FALSE dianggap tidak login meskipun cookienya valid.

Endpoint: POST /api/login (pesan gagal selalu "Username atau password salah"), POST /api/logout, GET /api/me, GET/POST/PATCH /api/users (owner; tambah, nonaktifkan, reset password; tolak jika menyebabkan tidak ada owner aktif; jangan pernah mengembalikan password_hash).
```
**Selesai jika:** dengan `wrangler pages dev`, login owner dan staf berhasil, staf yang memanggil `/api/users` mendapat 403, request tanpa cookie mendapat 401, dan pengguna nonaktif tidak bisa login.

---

## Tahap 5 — API layanan & pelanggan

```
Baca PRD F-02, F-03, §11 (services, customers), dan CLAUDE.md.

Endpoint:
- GET /api/services (aktif saja; owner dengan ?all=1 termasuk nonaktif).
- POST /api/services dan PATCH /api/services/:id (owner): fee_teknisi default memakai feeDefault(harga) jika tidak diisi; nonaktifkan dengan aktif=false, tidak ada hapus permanen.
- GET /api/customers?q= (min. 2 karakter; cari di nama dan no_hp; maks 20 hasil).
- POST /api/customers: normalisasi no. HP; jika no. HP sudah ada balas 409 { error, existing: {pelanggan} }.
Validasi semua input di backend (NFR-07).
```
**Selesai jika:** pelanggan dengan `0812…` dan `+62812…` terdeteksi sebagai orang yang sama, dan staf tidak bisa mengubah layanan (403).

---

## Tahap 6 — API order (inti sistem)

```
Baca PRD BR-01 s.d. BR-14, F-04, F-06, F-07, F-08, §11 (orders, contoh JSON), dan CLAUDE.md. Gunakan fungsi di server/rules.js; jangan menulis ulang hitungan di router.

Endpoint:
- POST /api/orders: validasi (min. 1 item, layanan aktif, validateDelivery, metode Cash/QRIS) → calcOrder dari data Layanan di sheet → buat id_order dan id_detail → tulis Order + Detail_Order dalam satu operasi tulis → cek ulang id dobel (tambah sufiks -B jika perlu) → balas 201 persis seperti contoh §11 termasuk wa_url.
- GET /api/orders?status=&from=&to=&q=&pengantar=me: terbaru di atas, cari no. nota/nama/no. HP, sertakan ringkasan item dan nama pelanggan.
- GET /api/orders/:id: detail + item + nama teknisi/pengantar.
- PATCH /api/orders/:id: selama Proses boleh mengisi id_teknisi per item, id_pengantar, metode_bayar. Dengan {status:"Selesai"}: tolak jika ada item tanpa teknisi; isi tanggal_selesai; tulis baris Fee_Staf (buildFeeRows). Order Selesai hanya bisa diubah owner; owner dapat membatalkan Selesai (status kembali Proses, baris Fee_Staf terkait dihapus).
- GET /api/orders/:id/nota → { text, wa_url }.
Setiap request memakai maks 1 batchGet.
```
**Selesai jika:** contoh request §11 menghasilkan balasan yang sama, menandai Selesai menulis baris Fee_Staf yang benar, staf tidak bisa mengedit order Selesai, dan `wa_url` membuka WhatsApp dengan teks Lampiran B.

---

## Tahap 7 — Upload & tampil foto (R2)

```
Baca PRD F-05, §11 (upload, foto), dan CLAUDE.md.

- POST /api/upload?order=&detail=: terima multipart, tolak jika bukan JPG/PNG/WEBP atau > 1 MB, pastikan detail itu milik order tersebut, simpan ke R2 dengan kunci orders/{id_order}/{id_detail}.jpg, update foto_key di Detail_Order, balas { foto_key }.
- GET /api/foto/:key (butuh login): stream dari R2 dengan Content-Type yang benar dan Cache-Control private.
- Buat src/lib/compressImage.js: kompres di browser, sisi terpanjang maks 1280 px, JPEG kualitas 0,8.
```
**Selesai jika:** foto dari HP terunggah di bawah 1 MB, tampil lewat `/api/foto/...`, dan tidak bisa dibuka tanpa login.

---

## Tahap 8 — API pengeluaran, fee saya, laporan, ekspor

```
Baca PRD F-09, F-10, F-11, F-12, BR-09 s.d. BR-11, dan CLAUDE.md. Endpoint ini dipakai halaman milik A2; ikuti format di API.md persis (jika ada yang harus berubah, perbarui API.md dan catat di NOTES-A2.md).

- GET/POST /api/expenses (owner saja; staf 403): daftar semua pengeluaran + tambah; nominal > 0; kategori dari daftar awal F-09.
- GET /api/fees/me?from=&to=: default bulan ini (WIB), total fee + total ongkir + rincian per order, hanya milik pengguna login.
- GET /api/reports?from=&to= (owner): satu batchGet → calcSummary; cache di memori maks 5 menit per kombinasi from/to (cache dikosongkan saat ada tulis order/pengeluaran).
- GET /api/reports/export?from=&to= (owner, P1): balas JSON (BUKAN file) dengan bentuk { periode, sheets: { Ringkasan: [...], Order: [...], Pengeluaran: [...], Fee: [...] } }, tiap sheet berupa array objek dengan kunci = judul kolom berbahasa Indonesia dan uang sebagai angka murni. Jangan memakai SheetJS di backend (aturan 11 CLAUDE.md).
- Buat src/lib/exportXlsx.js: fungsi exportReport(from, to) yang memanggil endpoint di atas, memuat SheetJS dengan import('xlsx') hanya saat dipanggil, membuat 4 sheet, memberi format angka rupiah (#,##0) dan lebar kolom wajar, lalu mengunduh file Laporan-Patula-{from}_{to}.xlsx.
- Perbarui API.md untuk endpoint export dan tulis di NOTES-A2.md: "Tombol Unduh Excel di Dashboard cukup memanggil exportReport(from, to) dari src/lib/exportXlsx.js."
```
**Selesai jika:** angka laporan sama dengan hitungan manual di data uji, staf mendapat 403 di `/api/expenses`, `/api/reports` dan `/api/reports/export`, file `.xlsx` hasil `exportReport()` bisa dibuka di Excel dengan 4 sheet, dan `npm run build` menunjukkan SheetJS ada di chunk terpisah (bukan di bundle utama).

---

## Tahap 9 — Shell aplikasi: routing, guard, navigasi

```
Baca PRD §12 (navigasi), NFR-01, dan CLAUDE.md.

- src/App.jsx: semua route PRD §12. Halaman milik A2 (Services, Expenses, MyFees, Dashboard) cukup diimpor dari src/pages; jika filenya belum ada, buat placeholder satu baris saja dan beri tahu A2.
- AuthProvider + RequireAuth + RequireRole: panggil /api/me saat app dibuka; belum login → /login; staf membuka halaman owner → arahkan ke /orders.
- src/components/layout/: bottom navigation di HP (Order, Pengeluaran khusus owner, Fee Saya, Dashboard khusus owner, Menu) dan sidebar di ≥ 1024 px. Menu berisi Layanan, Pengguna (owner), dan Logout.
- Komponen dasar di src/components/ui/: Button (≥ 44 px), Input, Select, Card, Spinner, Toast.
```
**Selesai jika:** navigasi tampil rapi di lebar 360 px dan di laptop, dan menu owner tidak muncul untuk staf.

---

## Tahap 10 — Halaman Login, Order, Order Baru, Detail Order, Pengguna

```
Baca PRD F-01, F-03 s.d. F-08, F-13, §12, dan CLAUDE.md. Pakai fungsi dari src/lib/api.js dan komponen src/components/ui/.

- Login: username, password, Masuk; setelah login staf → /orders, owner → /dashboard.
- Orders: tab Proses / Selesai / Antar-jemput saya, kolom cari, filter tanggal, tombol mengambang "+ Order Baru".
- OrderNew: cari/tambah pelanggan (tangani 409 dengan menawarkan pelanggan lama) → kartu item yang bisa ditambah/dihapus (layanan, jenis barang, teknisi opsional, foto dengan capture="environment") → jenis antar (ongkir terkunci 0 kecuali antar_berbayar; pengantar wajib untuk antar_gratis/antar_berbayar; tampilkan AREA_GRATIS_KETERANGAN) → metode bayar → total live → Simpan. Setelah tersimpan: unggah foto per item memakai id_detail, lalu tampilkan ringkasan + tombol "Kirim Nota WA".
- OrderDetail: info pelanggan, item + foto, total, isi teknisi yang kosong, Kirim Nota WA, Tandai Selesai dengan konfirmasi "Tandai PTL-… selesai?".
- Users (owner, P1): tabel, tambah, nonaktifkan, reset password.
Semua aksi punya indikator loading dan pesan error berbahasa Indonesia.
```
**Selesai jika:** dari HP, staf bisa input order 2 item + foto + kirim nota WA dalam ±2 menit (ukuran keberhasilan PRD §3).

---

## Tahap 11 — Deploy & akun uji

```
Baca PRD §9 (variabel lingkungan), NFR-06, NFR-09, NFR-10, dan CLAUDE.md.

- Pandu saya langkah demi langkah: buat project Cloudflare Pages dari repo GitHub, set build command & output, buat bucket R2 dan binding FOTO, isi secrets GOOGLE_SA_EMAIL, GOOGLE_SA_PRIVATE_KEY, SHEET_ID, SESSION_SECRET (beri perintah wrangler yang bisa saya salin).
- Buat README.md: deskripsi singkat, cara menjalankan lokal, cara seed, link demo, daftar akun uji (owner & staf, tanpa password asli di repo; tulis "lihat lampiran laporan"), dan cara owner mengunduh data ke Excel.
- Buat checklist proteksi sheet (NFR-09) untuk saya kerjakan manual di Google Sheets.
```
**Selesai jika:** aplikasi bisa dibuka di URL `*.pages.dev` dari HP, login berhasil, dan tidak ada secret yang ter-commit (cek dengan `git log -p | grep -i private`).

---

## Tahap 12 — Uji alur menyeluruh sebelum ke owner

```
Baca PRD §3 dan CLAUDE.md. Buat TEST-SCENARIO.md berisi skenario uji manual end-to-end untuk dipakai A5, lalu jalankan versi otomatisnya (skrip Node yang memanggil API deploy/lokal):
1. Owner login → tambah staf.
2. Staf login → order baru 2 item (2 teknisi berbeda), antar_berbayar ongkir 10.000 → nota WA sesuai Lampiran B.
3. Order ambil_sendiri dan antar_gratis masing-masing satu.
4. Tandai Selesai → cek Fee_Staf (fee per teknisi + ongkir ke pengantar).
5. Owner mencatat 2 pengeluaran.
6. Staf membuka /api/reports → 403, /api/expenses → 403; staf hanya melihat fee miliknya.
7. Owner membuka dashboard → laba = subtotal − fee − pengeluaran; rekap jenis antar 1/1/1.
Laporkan hasil tiap langkah (lolos/gagal) dan perbaiki yang gagal.
```
**Selesai jika:** semua langkah lolos. Serahkan `TEST-SCENARIO.md` ke A5 untuk uji dengan owner.
