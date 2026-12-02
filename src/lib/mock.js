// Data & perilaku tiruan untuk pengembangan frontend (VITE_MOCK=1).
// Bentuk balasan HARUS sama dengan API.md. Hitungan di sini hanya untuk tampilan dev;
// sumber aturan bisnis yang sebenarnya adalah server/rules.js.
//
// Sesi tiruan: default login sebagai owner (USR-01). Ganti dari konsol browser:
//   localStorage.setItem('patula_mock_user', 'USR-02')   // staf
//   localStorage.setItem('patula_mock_user', 'none')     // belum login
// Data di-reset setiap halaman dimuat ulang.

import { ApiError } from './api.js';

const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const clone = (x) => structuredClone(x);
const fail = (status, error, extra = {}) => {
  throw new ApiError(status, error, { error, ...extra });
};

// ---------- Waktu WIB ----------
const WIB_MS = 7 * 3600 * 1000;
const ymd = (d) => new Date(d.getTime() + WIB_MS).toISOString().slice(0, 10);
const todayYmd = () => ymd(new Date());
const addDays = (s, n) => ymd(new Date(new Date(`${s}T12:00:00+07:00`).getTime() + n * 86400000));
const isoAt = (s, hhmm) => `${s}T${hhmm}:00+07:00`;
const nowIso = () => new Date(Date.now() + WIB_MS).toISOString().slice(0, 19) + '+07:00';
const yymmdd = (s) => s.slice(2).replaceAll('-', '');
const monthStart = (s) => s.slice(0, 8) + '01';
const monthEnd = (s) => {
  const [y, m] = s.split('-').map(Number);
  return ymd(new Date(Date.UTC(y, m, 0, 5)));
};
const inRange = (d, from, to) => d && d >= from && d <= to;
const range = ({ from, to } = {}) => {
  const t = todayYmd();
  return { from: from || monthStart(t), to: to || monthEnd(t) };
};
const rupiah = (n) => 'Rp' + new Intl.NumberFormat('id-ID').format(n);
const feeDefault = (h) => Math.round((h * 0.3) / 100) * 100;

// ---------- Data awal ----------
const LAYANAN_A = [
  ['Fast Clean', 20000], ['Fast Clean White', 25000], ['Deep Clean', 30000],
  ['Deep Clean White', 35000], ['Deep Clean Express', 45000], ['Deep Clean Express White', 50000],
  ['Deep Clean Flatshoes', 20000], ['Deep Clean Bag Small', 20000], ['Deep Clean Bag Big', 35000],
  ['Deep Clean Topi', 20000], ['Deep Clean Sandal', 20000], ['Unyellowing', 40000],
  ['Suede Treatment 30', 30000], ['Suede Treatment 50', 50000], ['Suede Treatment 80', 80000],
  ['Suede Treatment 100', 100000], ['Suede Treatment 120', 120000], ['Suede Treatment 150', 150000],
  ['Repaint 30', 30000], ['Repaint 50', 50000], ['Repaint 80', 80000], ['Repaint 100', 100000],
  ['Repaint 120', 120000], ['Repaint 150', 150000], ['Suede Re-Dye 50', 50000],
  ['Suede Re-Dye 80', 80000], ['Suede Re-Dye 100', 100000], ['Suede Re-Dye 150', 150000],
  ['Suede Re-Dye 180', 180000], ['Suede Re-Dye 200', 200000], ['Suede Re-Dye 250', 250000],
  ['Helm Treatment Half Face', 35000], ['Helm Treatment Full Face', 55000],
  ['Reglue Minor 30', 30000], ['Reglue Minor 50', 50000], ['Reglue Mayor 80', 80000],
  ['Dempul Minor 40', 40000], ['Dempul Minor 60', 60000], ['Dempul Minor 80', 80000],
  ['Tambahan 5', 5000], ['Tambahan 10', 10000], ['Tambahan 15', 15000],
];

const KATEGORI = ['Bahan & sabun', 'Peralatan', 'Listrik & air', 'Sewa', 'Gaji', 'Transport', 'Lain-lain'];

const db = {
  layanan: LAYANAN_A.map(([nama_layanan, harga], i) => ({
    id_layanan: `LAY-${String(i + 1).padStart(3, '0')}`,
    nama_layanan,
    harga,
    fee_teknisi: feeDefault(harga),
    aktif: true,
  })),
  pengguna: [
    { id_pengguna: 'USR-01', nama: 'Rina (Owner)', username: 'owner', peran: 'owner', no_hp: '6281234500001', aktif: true },
    { id_pengguna: 'USR-02', nama: 'Dimas', username: 'dimas', peran: 'staf', no_hp: '6281234500002', aktif: true },
    { id_pengguna: 'USR-03', nama: 'Sari', username: 'sari', peran: 'staf', no_hp: '6281234500003', aktif: true },
  ],
  pelanggan: [
    ['Budi Santoso', '6281211110001', 'Jl. Taman Siswa No. 5, Sekaran'],
    ['Ayu Lestari', '6285722220002', 'Kos Melati, Banaran'],
    ['Fajar Nugroho', '6289633330003', ''],
    ['Nadia Putri', '6281344440004', 'Perum Bukit Manyaran Permai'],
    ['Rizky Pratama', '6287855550005', 'Jl. Pemuda No. 120, Semarang'],
  ].map(([nama, no_hp, alamat], i) => ({
    id_pelanggan: `PLG-${String(i + 1).padStart(4, '0')}`,
    nama,
    no_hp,
    alamat,
    dibuat_pada: isoAt(addDays(todayYmd(), -20 + i), '10:00'),
  })),
  order: [],
  detail: [],
  fee: [],
  pengeluaran: [],
};

const layananById = (id) => db.layanan.find((l) => l.id_layanan === id);
const userById = (id) => db.pengguna.find((u) => u.id_pengguna === id);
const namaUser = (id) => userById(id)?.nama ?? null;

function buildFeeRows(order) {
  const items = db.detail.filter((d) => d.id_order === order.id_order);
  const perTeknisi = new Map();
  for (const d of items) perTeknisi.set(d.id_teknisi, (perTeknisi.get(d.id_teknisi) || 0) + d.fee_teknisi);
  const rows = [...perTeknisi].map(([id_pengguna, nominal]) => ({ id_pengguna, jenis: 'fee', nominal }));
  if (order.ongkir > 0) rows.push({ id_pengguna: order.id_pengantar, jenis: 'ongkir', nominal: order.ongkir });
  return rows.map((r, i) => ({
    id_fee: `FEE-${order.id_order}-${String(i + 1).padStart(2, '0')}`,
    id_order: order.id_order,
    ...r,
    tanggal: order.tanggal_selesai,
  }));
}

// Seed order: [hariMundur, id_pelanggan, [[id_layanan, jenis_barang, id_teknisi, barang_ke?]], jenis_antar, ongkir, id_pengantar, metode, selesaiHariMundur|null]
const SEED_ORDERS = [
  [6, 'PLG-0001', [['LAY-002', 'Sneakers putih', 'USR-02', 1], ['LAY-012', 'Sneakers putih', 'USR-03', 1]], 'antar_berbayar', 10000, 'USR-03', 'QRIS', 4],
  [5, 'PLG-0002', [['LAY-009', 'Tas ransel hitam', 'USR-02']], 'ambil_sendiri', 0, null, 'Cash', 3],
  [4, 'PLG-0003', [['LAY-003', 'Sepatu kanvas', 'USR-03'], ['LAY-010', 'Topi baseball', 'USR-03']], 'antar_gratis', 0, 'USR-02', 'Cash', 2],
  [3, 'PLG-0004', [['LAY-033', 'Helm full face', 'USR-02']], 'antar_berbayar', 15000, 'USR-01', 'QRIS', 1],
  [1, 'PLG-0005', [['LAY-014', 'Sepatu suede coklat', 'USR-02'], ['LAY-040', 'Tali sepatu', null]], 'antar_gratis', 0, 'USR-03', 'QRIS', null],
  [0, 'PLG-0001', [['LAY-001', 'Running shoes', null]], 'ambil_sendiri', 0, null, 'Cash', null],
];

for (const [ago, idPlg, items, jenis_antar, ongkir, id_pengantar, metode_bayar, doneAgo] of SEED_ORDERS) {
  const tgl = addDays(todayYmd(), -ago);
  const n = db.order.filter((o) => o.tanggal_masuk === tgl).length + 1;
  const id_order = `PTL-${yymmdd(tgl)}-${String(n).padStart(3, '0')}`;
  let subtotal = 0;
  const nomorBarang = new Map();
  items.forEach(([id_layanan, jenis_barang, id_teknisi, ke], i) => {
    const l = layananById(id_layanan);
    subtotal += l.harga;
    const kunci = ke ?? `#${i}`;
    if (!nomorBarang.has(kunci)) nomorBarang.set(kunci, nomorBarang.size + 1);
    db.detail.push({
      id_detail: `${id_order}-${String(i + 1).padStart(2, '0')}`,
      id_order, id_layanan, id_teknisi, jenis_barang,
      harga: l.harga, fee_teknisi: l.fee_teknisi, foto_key: '',
      id_barang: `${id_order}-B${nomorBarang.get(kunci)}`,
      // BR-16: order Selesai = semua Sudah; order Proses: yang sudah punya teknisi dianggap Sudah (contoh antre QA)
      status_kerja: doneAgo !== null || (id_teknisi && i === 0) ? 'Sudah' : 'Belum',
    });
  });
  const order = {
    id_order, tanggal_masuk: tgl, id_pelanggan: idPlg, id_penginput: 'USR-02', id_pengantar,
    jenis_antar, subtotal, ongkir, total: subtotal + ongkir, metode_bayar,
    status: doneAgo === null ? 'Proses' : 'Selesai',
    tanggal_selesai: doneAgo === null ? '' : addDays(todayYmd(), -doneAgo),
    dibuat_pada: isoAt(tgl, '09:15'),
  };
  db.order.push(order);
  if (order.status === 'Selesai') db.fee.push(...buildFeeRows(order));
}

[
  [5, 'Bahan & sabun', 85000, 'Sabun cuci sepatu 2 botol', 'USR-02'],
  [4, 'Transport', 20000, 'Bensin antar barang', 'USR-03'],
  [2, 'Peralatan', 45000, 'Sikat suede', 'USR-01'],
  [0, 'Listrik & air', 150000, 'Token listrik', 'USR-01'],
].forEach(([ago, kategori, nominal, keterangan, id_pencatat]) => {
  const tanggal = addDays(todayYmd(), -ago);
  const n = db.pengeluaran.filter((e) => e.tanggal === tanggal).length + 1;
  db.pengeluaran.push({
    id_pengeluaran: `EXP-${yymmdd(tanggal)}-${String(n).padStart(3, '0')}`,
    tanggal, kategori, nominal, keterangan, id_pencatat, dibuat_pada: isoAt(tanggal, '16:00'),
  });
});

// ---------- Sesi ----------
const LS_KEY = 'patula_mock_user';
const currentId = () => {
  const v = globalThis.localStorage?.getItem(LS_KEY);
  return v === null || v === undefined ? 'USR-01' : v;
};
function requireAuth() {
  const u = userById(currentId());
  if (!u || !u.aktif) fail(401, 'Silakan login terlebih dahulu');
  return u;
}
function requireOwner() {
  const u = requireAuth();
  if (u.peran !== 'owner') fail(403, 'Anda tidak memiliki akses');
  return u;
}
const publicUser = ({ id_pengguna, nama, username, peran, no_hp, aktif }) =>
  ({ id_pengguna, nama, username, peran, no_hp, aktif });

// ---------- Auth ----------
export async function login(username, password) {
  await delay();
  const u = db.pengguna.find((x) => x.username === String(username).trim().toLowerCase());
  if (!u || !u.aktif || !password) fail(401, 'Username atau password salah');
  globalThis.localStorage?.setItem(LS_KEY, u.id_pengguna);
  return { id_pengguna: u.id_pengguna, nama: u.nama, peran: u.peran };
}
export async function logout() {
  await delay(100);
  globalThis.localStorage?.setItem(LS_KEY, 'none');
  return { ok: true };
}
export async function getMe() {
  await delay(100);
  const { id_pengguna, nama, username, peran, no_hp } = requireAuth();
  return { id_pengguna, nama, username, peran, no_hp };
}

// ---------- Layanan ----------
export async function getServices({ all = false } = {}) {
  await delay();
  const u = requireAuth();
  const list = all && u.peran === 'owner' ? db.layanan : db.layanan.filter((l) => l.aktif);
  return { services: clone(list) };
}

function validateService(data, partial) {
  if (!partial || 'nama_layanan' in data) {
    if (!String(data.nama_layanan ?? '').trim()) fail(400, 'Nama layanan wajib diisi');
  }
  if (!partial || 'harga' in data) {
    if (!Number.isInteger(data.harga) || data.harga <= 0) fail(400, 'Harga harus angka bulat > 0');
  }
  if (data.fee_teknisi !== undefined && data.fee_teknisi !== null) {
    if (!Number.isInteger(data.fee_teknisi) || data.fee_teknisi < 0) fail(400, 'Fee teknisi harus angka bulat ≥ 0');
  }
}

export async function createService(data) {
  await delay();
  requireOwner();
  validateService(data, false);
  const nama_layanan = data.nama_layanan.trim();
  if (db.layanan.some((x) => x.nama_layanan.toLowerCase() === nama_layanan.toLowerCase())) {
    fail(409, 'Nama layanan sudah dipakai');
  }
  const fee_teknisi = data.fee_teknisi ?? feeDefault(data.harga);
  if (fee_teknisi > data.harga) {
    fail(400, 'Fee teknisi tidak boleh melebihi harga');
  }
  const l = {
    id_layanan: `LAY-${String(db.layanan.length + 1).padStart(3, '0')}`,
    nama_layanan,
    harga: data.harga,
    fee_teknisi,
    aktif: data.aktif ?? true,
  };
  db.layanan.push(l);
  return clone(l);
}

export async function updateService(id, data) {
  await delay();
  requireOwner();
  const l = layananById(id);
  if (!l) fail(404, 'Layanan tidak ditemukan');
  validateService(data, true);
  if ('nama_layanan' in data) {
    const namaTrim = data.nama_layanan.trim();
    if (db.layanan.some((x) => x.id_layanan !== id && x.nama_layanan.toLowerCase() === namaTrim.toLowerCase())) {
      fail(409, 'Nama layanan sudah dipakai');
    }
    l.nama_layanan = namaTrim;
  }
  const nextHarga = 'harga' in data ? data.harga : l.harga;
  const nextFee = 'fee_teknisi' in data && data.fee_teknisi !== null ? data.fee_teknisi : l.fee_teknisi;
  if (nextFee > nextHarga) {
    fail(400, 'Fee teknisi tidak boleh melebihi harga');
  }
  for (const k of ['harga', 'fee_teknisi', 'aktif']) {
    if (k in data) l[k] = data[k];
  }
  return clone(l);
}

// ---------- Pelanggan ----------
function normalizePhone(input) {
  let s = String(input ?? '').replace(/[\s\-().]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('0')) s = '62' + s.slice(1);
  else if (s.startsWith('8')) s = '62' + s;
  return /^628\d{7,11}$/.test(s) ? s : null;
}
export async function searchCustomers(q) {
  await delay();
  requireAuth();
  const s = String(q ?? '').trim().toLowerCase();
  if (s.length < 2) fail(400, 'Kata kunci minimal 2 karakter');
  const phone = normalizePhone(s);
  const digits = s.replace(/\D/g, '');
  const res = db.pelanggan.filter(
    (p) =>
      p.nama.toLowerCase().includes(s) ||
      (digits.length >= 2 && p.no_hp.includes(digits)) ||
      (phone && p.no_hp === phone)
  );
  return { customers: clone(res.slice(0, 20)) };
}
export async function createCustomer(data) {
  await delay();
  requireAuth();
  const nama = String(data?.nama ?? '').trim();
  if (!nama) fail(400, 'Nama pelanggan wajib diisi');
  const no_hp = normalizePhone(data?.no_hp);
  if (!no_hp) fail(400, 'No. HP tidak valid');
  const existing = db.pelanggan.find((p) => p.no_hp === no_hp);
  if (existing) fail(409, 'No. HP sudah terdaftar', { existing: clone(existing) });
  const p = {
    id_pelanggan: `PLG-${String(db.pelanggan.length + 1).padStart(4, '0')}`,
    nama, no_hp, alamat: String(data?.alamat ?? '').trim(), dibuat_pada: nowIso(),
  };
  db.pelanggan.push(p);
  return clone(p);
}

// ---------- Order ----------
const pelangganRingkas = (id) => {
  const p = db.pelanggan.find((x) => x.id_pelanggan === id);
  return p ? { id_pelanggan: p.id_pelanggan, nama: p.nama, no_hp: p.no_hp } : null;
};
const isJobSaya = (d, u) => !!d.id_teknisi && d.id_teknisi === u.id_pengguna && d.status_kerja !== 'Sudah';
function orderSummary(o, u) {
  const items = db.detail.filter((d) => d.id_order === o.id_order);
  return {
    ...clone(o),
    nama_pengantar: namaUser(o.id_pengantar),
    pelanggan: pelangganRingkas(o.id_pelanggan),
    jumlah_item: items.length,
    jumlah_sudah: items.filter((d) => d.status_kerja === 'Sudah').length,
    jumlah_tersedia: items.filter((d) => !d.id_teknisi).length,
    jumlah_job_saya: items.filter((d) => isJobSaya(d, u)).length,
    ringkasan_item: items.map((d) => layananById(d.id_layanan)?.nama_layanan).join(', '),
  };
}
function orderDetail(o) {
  const p = db.pelanggan.find((x) => x.id_pelanggan === o.id_pelanggan);
  return {
    ...clone(o),
    nama_penginput: namaUser(o.id_penginput),
    nama_pengantar: namaUser(o.id_pengantar),
    pelanggan: p ? clone(p) : null,
    items: db.detail
      .filter((d) => d.id_order === o.id_order)
      .map((d) => ({
        ...clone(d),
        nama_layanan: layananById(d.id_layanan)?.nama_layanan ?? d.id_layanan,
        nama_teknisi: namaUser(d.id_teknisi),
      })),
  };
}
const findOrder = (id) => db.order.find((o) => o.id_order === id) || fail(404, 'Order tidak ditemukan');

export async function getOrders({ status, from, to, q, pengantar, job } = {}) {
  await delay();
  const u = requireAuth();
  let list = db.order;
  if (status === 'Proses' || status === 'Selesai') list = list.filter((o) => o.status === status);
  if (from) list = list.filter((o) => o.tanggal_masuk >= from);
  if (to) list = list.filter((o) => o.tanggal_masuk <= to);
  if (pengantar === 'me') list = list.filter((o) => o.id_pengantar === u.id_pengguna);
  if (job) {
    const cocok = job === 'tersedia' ? (d) => !d.id_teknisi : job === 'saya' ? (d) => isJobSaya(d, u) : fail(400, 'Filter job harus tersedia atau saya');
    list = list.filter((o) => o.status === 'Proses' && db.detail.some((d) => d.id_order === o.id_order && cocok(d)));
  }
  if (q) {
    const s = String(q).trim().toLowerCase();
    const digits = s.replace(/\D/g, '');
    list = list.filter((o) => {
      const p = pelangganRingkas(o.id_pelanggan);
      return (
        o.id_order.toLowerCase().includes(s) ||
        p?.nama.toLowerCase().includes(s) ||
        (digits.length >= 3 && p?.no_hp.includes(digits.replace(/^0/, '')))
      );
    });
  }
  list = [...list].sort((a, b) => b.dibuat_pada.localeCompare(a.dibuat_pada) || b.id_order.localeCompare(a.id_order));
  return { orders: list.map((o) => orderSummary(o, u)) };
}

export async function getOrder(id) {
  await delay();
  requireAuth();
  return orderDetail(findOrder(id));
}

export async function createOrder(data) {
  await delay(500);
  const u = requireAuth();
  const items = Array.isArray(data?.items) ? data.items : [];
  if (!items.length) fail(400, 'Minimal 1 item');
  if (!db.pelanggan.some((p) => p.id_pelanggan === data.id_pelanggan)) fail(400, 'Pelanggan tidak ditemukan');
  if (!['Cash', 'QRIS'].includes(data.metode_bayar)) fail(400, 'Metode bayar harus Cash atau QRIS');
  const { jenis_antar, id_pengantar } = data;
  const ongkir = Number(data.ongkir) || 0;
  if (!['ambil_sendiri', 'antar_gratis', 'antar_berbayar'].includes(jenis_antar)) fail(400, 'Jenis antar tidak valid');
  if (jenis_antar === 'ambil_sendiri' && id_pengantar) fail(400, 'Ambil sendiri tidak boleh ada pengantar');
  if (jenis_antar !== 'ambil_sendiri' && !userById(id_pengantar)) fail(400, 'Pengantar wajib diisi');
  if (jenis_antar !== 'antar_berbayar' && ongkir !== 0) fail(400, 'Ongkir hanya untuk antar-jemput luar area');
  if (jenis_antar === 'antar_berbayar' && !(Number.isInteger(ongkir) && ongkir > 0)) fail(400, 'Ongkir wajib lebih dari 0');

  const tgl = todayYmd();
  const n = db.order.filter((o) => o.tanggal_masuk === tgl).length + 1;
  const id_order = `PTL-${yymmdd(tgl)}-${String(n).padStart(3, '0')}`;
  const nomorBarang = new Map();
  const rows = items.map((it, i) => {
    const l = layananById(it.id_layanan);
    if (!l || !l.aktif) fail(400, `Layanan item ${i + 1} tidak valid`);
    if (it.id_teknisi) fail(400, `Item ${i + 1}: teknisi tidak diisi saat input order, teknisi mengambil job sendiri`);
    const kunci = it.barang_ke ?? `#${i}`;
    if (!nomorBarang.has(kunci)) nomorBarang.set(kunci, nomorBarang.size + 1);
    return {
      id_barang: `${id_order}-B${nomorBarang.get(kunci)}`,
      id_detail: `${id_order}-${String(i + 1).padStart(2, '0')}`,
      id_order, id_layanan: l.id_layanan, id_teknisi: null,
      jenis_barang: String(it.jenis_barang ?? '').trim(),
      harga: l.harga, fee_teknisi: l.fee_teknisi, foto_key: '', status_kerja: 'Belum',
    };
  });
  const subtotal = rows.reduce((s, r) => s + r.harga, 0);
  const order = {
    id_order, tanggal_masuk: tgl, id_pelanggan: data.id_pelanggan, id_penginput: u.id_pengguna,
    id_pengantar: jenis_antar === 'ambil_sendiri' ? null : id_pengantar,
    jenis_antar, subtotal, ongkir, total: subtotal + ongkir, metode_bayar: data.metode_bayar,
    status: 'Proses', tanggal_selesai: '', dibuat_pada: nowIso(),
  };
  db.order.push(order);
  db.detail.push(...rows);
  return {
    id_order, subtotal, jenis_antar, ongkir, total: order.total,
    items: rows.map(({ id_detail, id_barang, harga, fee_teknisi }) => ({ id_detail, id_barang, harga, fee_teknisi })),
    wa_url: notaFor(order).wa_url,
  };
}

export async function updateOrder(id, data) {
  await delay();
  const u = requireAuth();
  const o = findOrder(id);
  const isOwner = u.peran === 'owner';

  if (data.status === 'Proses') {
    if (!isOwner) fail(403, 'Hanya owner yang bisa membatalkan status Selesai');
    if (o.status !== 'Selesai') fail(400, 'Order belum Selesai');
    o.status = 'Proses';
    o.tanggal_selesai = '';
    db.fee = db.fee.filter((f) => f.id_order !== o.id_order);
    return orderDetail(o);
  }
  if (o.status === 'Selesai' && !isOwner) fail(403, 'Order Selesai hanya bisa diubah owner');
  if (data.status === 'Selesai' && !isOwner) fail(403, 'Hanya owner yang bisa menyelesaikan order (setelah QA)');

  if (Array.isArray(data.items)) {
    for (const it of data.items) {
      const d = db.detail.find((x) => x.id_detail === it.id_detail && x.id_order === o.id_order);
      if (!d) fail(400, `Item ${it.id_detail} tidak ada di order ini`);
      const aksi = [it.ambil === true, it.lepas === true, it.id_teknisi !== undefined].filter(Boolean).length;
      if (aksi > 1) fail(400, 'Pilih salah satu: ambil, lepas, atau id_teknisi');
      if (!aksi && it.status_kerja === undefined) fail(400, 'Item harus berisi ambil, lepas, id_teknisi, atau status_kerja');
      let teknisi = d.id_teknisi || null;
      if (it.ambil === true) {
        if (teknisi && teknisi !== u.id_pengguna) fail(409, `Job sudah diambil ${namaUser(teknisi)}`);
        teknisi = u.id_pengguna;
      } else if (it.lepas === true) {
        if (teknisi !== u.id_pengguna) fail(403, 'Hanya bisa melepas job milik sendiri');
        if (d.status_kerja === 'Sudah') fail(400, 'Batalkan tanda sudah dikerjakan dulu sebelum melepas job');
        teknisi = null;
      } else if (it.id_teknisi !== undefined) {
        if (!isOwner) fail(403, 'Hanya owner yang bisa menunjuk teknisi; ambil job lewat tombol Ambil');
        if (it.id_teknisi && !userById(it.id_teknisi)) fail(400, 'Teknisi tidak valid');
        teknisi = it.id_teknisi || null;
      }
      if (teknisi !== (d.id_teknisi || null)) d.status_kerja = 'Belum'; // BR-16: ganti teknisi = kerjakan ulang
      d.id_teknisi = teknisi;
      if (it.status_kerja !== undefined) {
        if (!['Belum', 'Sudah'].includes(it.status_kerja)) fail(400, 'status_kerja harus Belum atau Sudah');
        if (!isOwner && d.id_teknisi !== u.id_pengguna) fail(403, 'Hanya teknisi treatment ini atau owner yang bisa mengubah status pengerjaannya');
        if (it.status_kerja === 'Sudah' && !d.id_teknisi) fail(400, 'Isi teknisi dulu sebelum menandai sudah dikerjakan');
        d.status_kerja = it.status_kerja;
      }
    }
  }
  if ('id_pengantar' in data) {
    if (o.jenis_antar === 'ambil_sendiri' && data.id_pengantar) fail(400, 'Ambil sendiri tidak boleh ada pengantar');
    if (o.jenis_antar !== 'ambil_sendiri' && !userById(data.id_pengantar)) fail(400, 'Pengantar wajib diisi');
    o.id_pengantar = data.id_pengantar || null;
  }
  if ('metode_bayar' in data) {
    if (!['Cash', 'QRIS'].includes(data.metode_bayar)) fail(400, 'Metode bayar harus Cash atau QRIS');
    o.metode_bayar = data.metode_bayar;
  }
  if (data.status === 'Selesai') {
    if (o.status !== 'Proses') fail(400, 'Order sudah Selesai');
    const items = db.detail.filter((d) => d.id_order === o.id_order);
    if (items.some((d) => !d.id_teknisi)) fail(400, 'Semua item harus punya teknisi sebelum Selesai');
    const belum = items.filter((d) => d.status_kerja !== 'Sudah').length;
    if (belum) fail(400, `Masih ada ${belum} treatment yang belum ditandai sudah dikerjakan`);
    o.status = 'Selesai';
    o.tanggal_selesai = todayYmd();
    db.fee.push(...buildFeeRows(o));
  }
  return orderDetail(o);
}

/** Hapus order salah input (owner saja, hanya order Proses) — sama dengan DELETE /api/orders/:id. */
export async function deleteOrder(id) {
  await delay();
  requireOwner();
  const o = findOrder(id);
  if (o.status === 'Selesai') fail(400, 'Batalkan status Selesai dulu sebelum menghapus order');
  db.order = db.order.filter((x) => x.id_order !== o.id_order);
  db.detail = db.detail.filter((x) => x.id_order !== o.id_order);
  db.fee = db.fee.filter((x) => x.id_order !== o.id_order);
  return { ok: true, id_order: o.id_order };
}

function notaFor(o) {
  const p = db.pelanggan.find((x) => x.id_pelanggan === o.id_pelanggan);
  const items = db.detail.filter((d) => d.id_order === o.id_order);
  const [y, m, d] = o.tanggal_masuk.split('-');
  const lines = [
    '*NOTA PATULA.CO*',
    `No. Nota : ${o.id_order}`,
    `Tanggal  : ${d}/${m}/${y}`,
    `Pelanggan: ${p?.nama ?? '-'}`,
    '',
    'Rincian:',
    ...items.flatMap((it, i) => [
      `${i + 1}. ${layananById(it.id_layanan)?.nama_layanan} – ${it.jenis_barang}`,
      `   ${rupiah(it.harga)}`,
    ]),
    '',
    `Subtotal : ${rupiah(o.subtotal)}`,
  ];
  if (o.jenis_antar === 'antar_gratis') lines.push('Antar-jemput: Area UNNES', 'Ongkir   : GRATIS');
  if (o.jenis_antar === 'antar_berbayar') lines.push('Antar-jemput: Luar area', `Ongkir   : ${rupiah(o.ongkir)}`);
  lines.push(
    `*TOTAL   : ${rupiah(o.total)}*`,
    `Bayar    : ${o.metode_bayar}`,
    '',
    `Status: ${o.status === 'Selesai' ? 'Selesai' : 'Sedang diproses'}`,
    'Terima kasih telah mempercayakan barang Anda ke Patula.co 🙏'
  );
  const text = lines.join('\n');
  return { text, wa_url: `https://wa.me/${p?.no_hp ?? ''}?text=${encodeURIComponent(text)}` };
}

export async function getNota(id) {
  await delay();
  requireAuth();
  return notaFor(findOrder(id));
}

// ---------- Foto ----------
export async function uploadFoto(idOrder, idDetail, file) {
  await delay(800);
  requireAuth();
  const d = db.detail.find((x) => x.id_detail === idDetail && x.id_order === idOrder);
  if (!d) fail(400, 'Item tidak ada di order ini');
  if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) fail(400, 'Format foto harus JPG, PNG, atau WEBP');
  if (file && file.size > 1024 * 1024) fail(400, 'Ukuran foto maksimal 1 MB');
  // Foto per barang: disimpan di treatment pertama barang itu.
  const target = db.detail.filter((x) => x.id_order === idOrder && x.id_barang === d.id_barang).sort((a, b) => a.id_detail.localeCompare(b.id_detail))[0] || d;
  target.foto_key = `orders/${idOrder}/${target.id_detail}.jpg`;
  return { foto_key: target.foto_key, id_detail: target.id_detail };
}

// ---------- Pengeluaran ----------
export async function getExpenses(filter = {}) {
  await delay();
  const u = requireAuth();
  const { from, to } = range(filter);
  let list = db.pengeluaran.filter((e) => inRange(e.tanggal, from, to));
  if (u.peran !== 'owner') list = list.filter((e) => e.id_pencatat === u.id_pengguna);
  list = [...list].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.id_pengeluaran.localeCompare(a.id_pengeluaran));
  return {
    from, to,
    kategori: [...KATEGORI],
    expenses: list.map((e) => ({ ...clone(e), nama_pencatat: namaUser(e.id_pencatat) })),
  };
}
export async function createExpense(data) {
  await delay();
  const u = requireAuth();
  const tanggal = data?.tanggal || todayYmd();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) fail(400, 'Tanggal tidak valid');
  if (!KATEGORI.includes(data?.kategori)) fail(400, 'Kategori tidak valid');
  if (!Number.isInteger(data?.nominal) || data.nominal <= 0) fail(400, 'Nominal harus angka lebih dari 0');
  const n = db.pengeluaran.filter((e) => e.tanggal === tanggal).length + 1;
  const e = {
    id_pengeluaran: `EXP-${yymmdd(tanggal)}-${String(n).padStart(3, '0')}`,
    tanggal, kategori: data.kategori, nominal: data.nominal,
    keterangan: String(data.keterangan ?? '').trim(), id_pencatat: u.id_pengguna, dibuat_pada: nowIso(),
  };
  db.pengeluaran.push(e);
  return { ...clone(e), nama_pencatat: u.nama };
}

// ---------- Fee saya ----------
export async function getMyFees(filter = {}) {
  await delay();
  const u = requireAuth();
  const { from, to } = range(filter);
  const rows = db.fee
    .filter((f) => f.id_pengguna === u.id_pengguna && inRange(f.tanggal, from, to))
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.id_fee.localeCompare(b.id_fee));
  const total_fee = rows.filter((f) => f.jenis === 'fee').reduce((s, f) => s + f.nominal, 0);
  const total_ongkir = rows.filter((f) => f.jenis === 'ongkir').reduce((s, f) => s + f.nominal, 0);
  return {
    from, to, total_fee, total_ongkir, total: total_fee + total_ongkir,
    rincian: rows.map(({ id_fee, id_order, jenis, nominal, tanggal }) => ({ id_fee, id_order, jenis, nominal, tanggal })),
  };
}

// ---------- Laporan ----------
function summary(from, to) {
  const selesai = db.order.filter((o) => o.status === 'Selesai' && inRange(o.tanggal_selesai, from, to));
  const ids = new Set(selesai.map((o) => o.id_order));
  const details = db.detail.filter((d) => ids.has(d.id_order));
  const fees = db.fee.filter((f) => inRange(f.tanggal, from, to));
  const exps = db.pengeluaran.filter((e) => inRange(e.tanggal, from, to));
  const sum = (arr, k) => arr.reduce((s, x) => s + x[k], 0);

  const pendapatan = sum(selesai, 'subtotal');
  const total_fee = sum(fees.filter((f) => f.jenis === 'fee'), 'nominal');
  const total_ongkir = sum(fees.filter((f) => f.jenis === 'ongkir'), 'nominal');
  const total_pengeluaran = sum(exps, 'nominal');

  const harian = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    harian.push({ tanggal: d, pendapatan: sum(selesai.filter((o) => o.tanggal_selesai === d), 'subtotal') });
  }
  const perKat = new Map();
  for (const e of exps) perKat.set(e.kategori, (perKat.get(e.kategori) || 0) + e.nominal);
  const perStaf = new Map();
  for (const f of fees) {
    const r = perStaf.get(f.id_pengguna) || { id_pengguna: f.id_pengguna, nama: namaUser(f.id_pengguna), fee: 0, ongkir: 0 };
    r[f.jenis] += f.nominal;
    perStaf.set(f.id_pengguna, r);
  }
  const perLay = new Map();
  for (const d of details) {
    const r = perLay.get(d.id_layanan) || { id_layanan: d.id_layanan, nama_layanan: layananById(d.id_layanan)?.nama_layanan, jumlah: 0, pendapatan: 0 };
    r.jumlah += 1;
    r.pendapatan += d.harga;
    perLay.set(d.id_layanan, r);
  }
  const masuk = db.order.filter((o) => inRange(o.tanggal_masuk, from, to));
  const jenis_antar = { ambil_sendiri: 0, antar_gratis: 0, antar_berbayar: 0 };
  for (const o of masuk) jenis_antar[o.jenis_antar] += 1;

  return {
    from, to,
    ringkasan: {
      order_selesai: selesai.length,
      pendapatan,
      total_ongkir,
      total_fee,
      total_pengeluaran,
      laba_bersih: pendapatan - total_fee - total_pengeluaran,
      order_proses: db.order.filter((o) => o.status === 'Proses').length,
    },
    pendapatan_harian: harian,
    pengeluaran_kategori: [...perKat].map(([kategori, nominal]) => ({ kategori, nominal })).sort((a, b) => b.nominal - a.nominal),
    rekap_staf: [...perStaf.values()].sort((a, b) => b.fee + b.ongkir - (a.fee + a.ongkir)),
    layanan_terlaris: [...perLay.values()].sort((a, b) => b.jumlah - a.jumlah || b.pendapatan - a.pendapatan).slice(0, 5),
    jenis_antar,
  };
}

export async function getReports(filter = {}) {
  await delay(500);
  requireOwner();
  const { from, to } = range(filter);
  return summary(from, to);
}

export async function getReportExport(filter = {}) {
  await delay(500);
  requireOwner();
  const { from, to } = range(filter);
  const s = summary(from, to);
  const r = s.ringkasan;
  const selesai = db.order.filter((o) => o.status === 'Selesai' && inRange(o.tanggal_selesai, from, to));
  return {
    periode: { from, to },
    sheets: {
      Ringkasan: [
        { Keterangan: 'Jumlah order selesai', Nilai: r.order_selesai },
        { Keterangan: 'Pendapatan', Nilai: r.pendapatan },
        { Keterangan: 'Total ongkir', Nilai: r.total_ongkir },
        { Keterangan: 'Total fee teknisi', Nilai: r.total_fee },
        { Keterangan: 'Total pengeluaran', Nilai: r.total_pengeluaran },
        { Keterangan: 'Laba bersih', Nilai: r.laba_bersih },
        { Keterangan: 'Order masih proses', Nilai: r.order_proses },
        { Keterangan: 'Ambil sendiri', Nilai: s.jenis_antar.ambil_sendiri },
        { Keterangan: 'Antar-jemput gratis', Nilai: s.jenis_antar.antar_gratis },
        { Keterangan: 'Antar-jemput berbayar', Nilai: s.jenis_antar.antar_berbayar },
      ],
      Order: selesai.map((o) => ({
        'No. Nota': o.id_order,
        'Tanggal Masuk': o.tanggal_masuk,
        'Tanggal Selesai': o.tanggal_selesai,
        Pelanggan: pelangganRingkas(o.id_pelanggan)?.nama ?? '',
        'Jumlah Item': db.detail.filter((d) => d.id_order === o.id_order).length,
        'Jenis Antar': o.jenis_antar,
        Subtotal: o.subtotal,
        Ongkir: o.ongkir,
        Total: o.total,
        'Metode Bayar': o.metode_bayar,
        Pengantar: namaUser(o.id_pengantar) ?? '',
      })),
      Pengeluaran: db.pengeluaran
        .filter((e) => inRange(e.tanggal, from, to))
        .map((e) => ({
          'ID Pengeluaran': e.id_pengeluaran,
          Tanggal: e.tanggal,
          Kategori: e.kategori,
          Nominal: e.nominal,
          Keterangan: e.keterangan,
          Pencatat: namaUser(e.id_pencatat) ?? '',
        })),
      Fee: db.fee
        .filter((f) => inRange(f.tanggal, from, to))
        .map((f) => ({
          'ID Fee': f.id_fee,
          'No. Nota': f.id_order,
          Nama: namaUser(f.id_pengguna) ?? '',
          Jenis: f.jenis,
          Nominal: f.nominal,
          Tanggal: f.tanggal,
        })),
    },
  };
}

// ---------- Pengguna ----------
const activeOwners = () => db.pengguna.filter((u) => u.peran === 'owner' && u.aktif).length;

export async function getStaff() {
  await delay();
  requireAuth();
  return {
    staff: db.pengguna
      .filter((u) => u.aktif)
      .map(({ id_pengguna, nama, peran }) => ({ id_pengguna, nama, peran })),
  };
}
export async function getUsers() {
  await delay();
  requireOwner();
  return { users: db.pengguna.map(publicUser) };
}
export async function createUser(data) {
  await delay();
  requireOwner();
  const nama = String(data?.nama ?? '').trim();
  const username = String(data?.username ?? '').trim().toLowerCase();
  if (!nama) fail(400, 'Nama wajib diisi');
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) fail(400, 'Username 3–30 karakter (huruf kecil, angka, titik, garis bawah)');
  if (db.pengguna.some((u) => u.username === username)) fail(409, 'Username sudah dipakai');
  if (String(data?.password ?? '').length < 8) fail(400, 'Password minimal 8 karakter');
  if (!['owner', 'staf'].includes(data?.peran)) fail(400, 'Peran harus owner atau staf');
  const no_hp = data?.no_hp ? normalizePhone(data.no_hp) : '';
  if (no_hp === null) fail(400, 'No. HP tidak valid');
  const u = {
    id_pengguna: `USR-${String(db.pengguna.length + 1).padStart(2, '0')}`,
    nama, username, peran: data.peran, no_hp, aktif: true,
  };
  db.pengguna.push(u);
  return publicUser(u);
}
export async function updateUser(id, data) {
  await delay();
  requireOwner();
  const u = userById(id);
  if (!u) fail(404, 'Pengguna tidak ditemukan');
  if ('password' in data && String(data.password).length < 8) fail(400, 'Password minimal 8 karakter');
  if ('peran' in data && !['owner', 'staf'].includes(data.peran)) fail(400, 'Peran harus owner atau staf');
  const willRemoveOwner = u.peran === 'owner' && u.aktif && (data.aktif === false || data.peran === 'staf');
  if (willRemoveOwner && activeOwners() <= 1) fail(400, 'Minimal harus ada satu owner aktif');
  if ('no_hp' in data) {
    const hp = data.no_hp ? normalizePhone(data.no_hp) : '';
    if (hp === null) fail(400, 'No. HP tidak valid');
    u.no_hp = hp;
  }
  for (const k of ['nama', 'peran', 'aktif']) if (k in data) u[k] = data[k];
  return publicUser(u);
}
