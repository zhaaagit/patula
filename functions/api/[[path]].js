// Router catch-all untuk semua endpoint /api/* (PRD §11).
// Pola: withAuth(handler, { role, sheets }) → cek token → 1 batchGet (Pengguna + sheet yang
// dibutuhkan handler) → pengguna harus aktif → cek peran → handler({ ..., user, data }).

import { batchGet, batchUpdate, batchWrite, appendRows } from '../../server/sheets.js';
import {
  hashPassword,
  verifyPassword,
  verifyDummy,
  signSession,
  verifySession,
  readCookie,
  sessionCookie,
  clearSessionCookie,
} from '../../server/auth.js';
import {
  RuleError,
  STATUS,
  STATUS_KERJA,
  statusKerja,
  assertSiapSelesai,
  METODE_BAYAR,
  nextId,
  detailId,
  barangId,
  normalizePhone,
  feeDefault,
  nowJakarta,
  todayJakarta,
  isValidDate,
  inRange,
  toLayananMap,
  calcOrder,
  validateDelivery,
  buildFeeRows,
  buildNotaText,
  buildWaUrl,
  monthRangeJakarta,
  calcSummary,
  buildExportSheets,
  KATEGORI_PENGELUARAN,
} from '../../server/rules.js';

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

/** Error yang langsung dipetakan ke balasan { error } dengan status tertentu. */
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

async function readJson(request) {
  try {
    const body = await request.json();
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // jatuh ke error di bawah
  }
  throw new HttpError(400, 'Format data tidak valid (harus JSON objek)');
}

// ---------------------------------------------------------------------------
// Middleware sesi & peran
// ---------------------------------------------------------------------------

/** Token cookie → payload sesi, atau null. Tidak membaca sheet. */
async function parseSession({ request, env }) {
  const token = readCookie(request);
  return token ? verifySession(token, env.SESSION_SECRET) : null;
}

/**
 * Bungkus handler dengan cek sesi (401) lalu peran (403).
 * Pengguna dibaca ulang dari sheet Pengguna, jadi pengguna nonaktif atau yang perannya
 * diubah langsung berlaku meskipun cookienya masih sah. Sheet tambahan di `sheets` ikut
 * dibaca dalam batchGet yang sama (NFR-04) dan diberikan ke handler sebagai `data`.
 */
function withAuth(handler, { role = null, sheets = [] } = {}) {
  return async (ctx) => {
    const session = await parseSession(ctx);
    if (!session) throw new HttpError(401, 'Silakan login terlebih dahulu');
    const need = typeof sheets === 'function' ? sheets(ctx) : sheets;
    const data = await batchGet(ctx.env, ['Pengguna', ...need.filter((s) => s !== 'Pengguna')]);
    const user = data.Pengguna.find((u) => u.id_pengguna === session.id_pengguna);
    if (!user || user.aktif !== true) throw new HttpError(401, 'Sesi tidak berlaku, silakan login ulang');
    if (role && user.peran !== role) throw new HttpError(403, 'Anda tidak punya akses ke fitur ini');
    return handler({ ...ctx, session, user, data });
  };
}

const requireAuth = (handler, opts = {}) => withAuth(handler, opts);
const requireRole = (role, handler, opts = {}) => withAuth(handler, { ...opts, role });

// ---------------------------------------------------------------------------
// Pengguna: bentuk publik & validasi
// ---------------------------------------------------------------------------

const PERAN = ['owner', 'staf'];
const USERNAME_RE = /^[a-z0-9._]{3,30}$/;
const MIN_PASSWORD = 8;

/** Objek pengguna untuk dikirim ke browser. password_hash TIDAK PERNAH ikut. */
function publicUser(u) {
  return {
    id_pengguna: u.id_pengguna,
    nama: u.nama,
    username: u.username,
    peran: u.peran,
    no_hp: u.no_hp ?? '',
    aktif: u.aktif === true,
  };
}

const sameUsername = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

function validNama(v) {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, 'Nama wajib diisi');
  if (v.trim().length > 60) throw new HttpError(400, 'Nama maksimal 60 karakter');
  return v.trim();
}

function validUsername(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!USERNAME_RE.test(s)) {
    throw new HttpError(400, 'Username 3–30 karakter: huruf kecil, angka, titik, atau garis bawah');
  }
  return s;
}

function validPassword(v) {
  if (typeof v !== 'string' || v.length < MIN_PASSWORD) {
    throw new HttpError(400, `Password minimal ${MIN_PASSWORD} karakter`);
  }
  if (v.length > 128) throw new HttpError(400, 'Password maksimal 128 karakter');
  return v;
}

function validPeran(v) {
  if (!PERAN.includes(v)) throw new HttpError(400, 'Peran harus owner atau staf');
  return v;
}

/** No. HP opsional: kosong → '', selain itu dinormalisasi ke 628…. */
function validNoHp(v) {
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return '';
  const hp = normalizePhone(String(v));
  if (!hp) throw new HttpError(400, 'No. HP tidak valid');
  return hp;
}

function validAktif(v) {
  if (typeof v !== 'boolean') throw new HttpError(400, 'Nilai aktif harus true atau false');
  return v;
}

const hasActiveOwner = (users) => users.some((u) => u.peran === 'owner' && u.aktif === true);

// ---------------------------------------------------------------------------
// Handler: auth
// ---------------------------------------------------------------------------

const LOGIN_FAILED = 'Username atau password salah';

async function login({ request, env }) {
  const body = await readJson(request);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password) throw new HttpError(400, 'Username dan password wajib diisi');

  const { Pengguna } = await batchGet(env, ['Pengguna']);
  const user = Pengguna.find((u) => sameUsername(u.username, username));
  // Selalu jalankan PBKDF2 agar waktu respons tidak membocorkan apakah username ada.
  const ok = user ? await verifyPassword(password, user.password_hash) : await verifyDummy(password);
  if (!ok || user.aktif !== true) throw new HttpError(401, LOGIN_FAILED);

  const token = await signSession(user, env.SESSION_SECRET);
  return json(
    { id_pengguna: user.id_pengguna, nama: user.nama, peran: user.peran },
    200,
    { 'Set-Cookie': sessionCookie(token) },
  );
}

/** Logout cukup memeriksa tanda tangan cookie (tanpa baca sheet); cookie selalu dihapus. */
async function logout(ctx) {
  const session = await parseSession(ctx);
  const headers = { 'Set-Cookie': clearSessionCookie() };
  if (!session) return json({ error: 'Silakan login terlebih dahulu' }, 401, headers);
  return json({ ok: true }, 200, headers);
}

function me({ user }) {
  const { aktif, ...rest } = publicUser(user);
  return json(rest);
}

// ---------------------------------------------------------------------------
// Handler: kelola pengguna (owner, F-13)
// ---------------------------------------------------------------------------

function listUsers({ data }) {
  const users = [...data.Pengguna]
    .sort((a, b) => String(a.id_pengguna).localeCompare(String(b.id_pengguna)))
    .map(publicUser);
  return json({ users });
}

// Daftar pengguna aktif untuk dropdown teknisi/pengantar (semua peran; tanpa no. HP).
function listStaff({ data }) {
  const staff = data.Pengguna.filter((u) => u.aktif === true)
    .sort((a, b) => String(a.id_pengguna).localeCompare(String(b.id_pengguna)))
    .map((u) => ({ id_pengguna: u.id_pengguna, nama: u.nama, peran: u.peran }));
  return json({ staff });
}

async function createUser({ request, env, data }) {
  const body = await readJson(request);
  const row = {
    nama: validNama(body.nama),
    username: validUsername(body.username),
    peran: validPeran(body.peran),
    no_hp: validNoHp(body.no_hp),
    aktif: true,
  };
  const password = validPassword(body.password);
  if (data.Pengguna.some((u) => sameUsername(u.username, row.username))) {
    throw new HttpError(409, 'Username sudah dipakai');
  }
  row.id_pengguna = nextId('USR', data.Pengguna.map((u) => u.id_pengguna));
  row.password_hash = await hashPassword(password);
  await appendRows(env, 'Pengguna', [row]);
  return json(publicUser(row), 201);
}

const PATCH_FIELDS = ['nama', 'peran', 'no_hp', 'aktif', 'password'];

async function updateUser({ request, env, data, params }) {
  const target = data.Pengguna.find((u) => u.id_pengguna === params.id);
  if (!target) throw new HttpError(404, 'Pengguna tidak ditemukan');

  const body = await readJson(request);
  const fields = PATCH_FIELDS.filter((k) => body[k] !== undefined);
  if (!fields.length) throw new HttpError(400, 'Tidak ada data yang diubah');

  const values = {};
  if (body.nama !== undefined) values.nama = validNama(body.nama);
  if (body.peran !== undefined) values.peran = validPeran(body.peran);
  if (body.no_hp !== undefined) values.no_hp = validNoHp(body.no_hp);
  if (body.aktif !== undefined) values.aktif = validAktif(body.aktif);
  if (body.password !== undefined) values.password_hash = await hashPassword(validPassword(body.password));

  const updated = { ...target, ...values };
  const after = data.Pengguna.map((u) => (u === target ? updated : u));
  if (!hasActiveOwner(after)) throw new HttpError(400, 'Minimal harus ada satu owner aktif');

  await batchUpdate(env, [{ sheet: 'Pengguna', row: target._row, values }]);
  return json(publicUser(updated));
}

// ---------------------------------------------------------------------------
// Handler: layanan (F-02)
// ---------------------------------------------------------------------------

function publicService(s) {
  return {
    id_layanan: s.id_layanan,
    nama_layanan: s.nama_layanan,
    harga: s.harga,
    fee_teknisi: s.fee_teknisi,
    aktif: s.aktif === true,
  };
}

function validNamaLayanan(v) {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, 'Nama layanan wajib diisi');
  if (v.trim().length > 80) throw new HttpError(400, 'Nama layanan maksimal 80 karakter');
  return v.trim();
}

function validHarga(v) {
  if (!Number.isInteger(v) || v <= 0) throw new HttpError(400, 'Harga harus bilangan bulat lebih dari 0');
  return v;
}

function validFee(v) {
  if (!Number.isInteger(v) || v < 0) throw new HttpError(400, 'Fee teknisi harus bilangan bulat ≥ 0');
  return v;
}

const normNamaLayanan = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Nama unik di antara SEMUA layanan (termasuk nonaktif), tanpa beda huruf besar/kecil. */
function assertNamaUnik(nama, layanan, kecualiId = null) {
  const n = normNamaLayanan(nama);
  if (layanan.some((s) => s.id_layanan !== kecualiId && normNamaLayanan(s.nama_layanan) === n)) {
    throw new HttpError(409, 'Nama layanan sudah dipakai');
  }
}

function assertFeeTidakMelebihiHarga(fee, harga) {
  if (fee > harga) throw new HttpError(400, 'Fee teknisi tidak boleh melebihi harga');
}

/** Staf (atau owner tanpa ?all=1) hanya melihat layanan aktif. Urut id_layanan naik. */
function listServices({ url, user, data }) {
  const all = user.peran === 'owner' && url.searchParams.get('all') === '1';
  const services = data.Layanan.filter((s) => all || s.aktif === true)
    .sort((a, b) => String(a.id_layanan).localeCompare(String(b.id_layanan)))
    .map(publicService);
  return json({ services });
}

async function createService({ request, env, data }) {
  const body = await readJson(request);
  const harga = validHarga(body.harga);
  const row = {
    nama_layanan: validNamaLayanan(body.nama_layanan),
    harga,
    // F-02: fee kosong → 30% harga dibulatkan ke ratusan (BR-05), dihitung di rules.js.
    fee_teknisi: body.fee_teknisi === undefined || body.fee_teknisi === null ? feeDefault(harga) : validFee(body.fee_teknisi),
    aktif: body.aktif === undefined ? true : validAktif(body.aktif),
  };
  assertFeeTidakMelebihiHarga(row.fee_teknisi, row.harga);
  assertNamaUnik(row.nama_layanan, data.Layanan);
  row.id_layanan = nextId('LAY', data.Layanan.map((s) => s.id_layanan));
  await appendRows(env, 'Layanan', [row]);
  return json(publicService(row), 201);
}

const SERVICE_FIELDS = ['nama_layanan', 'harga', 'fee_teknisi', 'aktif'];

/** Ubah sebagian kolom. Mengubah harga TIDAK mengubah fee (API.md). Tidak ada hapus permanen. */
async function updateService({ request, env, data, params }) {
  const target = data.Layanan.find((s) => s.id_layanan === params.id);
  if (!target) throw new HttpError(404, 'Layanan tidak ditemukan');

  const body = await readJson(request);
  if (!SERVICE_FIELDS.some((k) => body[k] !== undefined)) throw new HttpError(400, 'Tidak ada data yang diubah');

  const values = {};
  if (body.nama_layanan !== undefined) values.nama_layanan = validNamaLayanan(body.nama_layanan);
  if (body.harga !== undefined) values.harga = validHarga(body.harga);
  if (body.fee_teknisi !== undefined) values.fee_teknisi = validFee(body.fee_teknisi);
  if (body.aktif !== undefined) values.aktif = validAktif(body.aktif);

  // Cek hanya yang disentuh, supaya edit lain tidak terblokir oleh data lama yang tidak konsisten.
  if (values.harga !== undefined || values.fee_teknisi !== undefined) {
    const merged = { ...target, ...values };
    assertFeeTidakMelebihiHarga(merged.fee_teknisi, merged.harga);
  }
  if (values.nama_layanan !== undefined) assertNamaUnik(values.nama_layanan, data.Layanan, target.id_layanan);

  await batchUpdate(env, [{ sheet: 'Layanan', row: target._row, values }]);
  return json(publicService({ ...target, ...values }));
}

// ---------------------------------------------------------------------------
// Handler: pelanggan (F-03)
// ---------------------------------------------------------------------------

const MIN_QUERY = 2;
const MAX_CUSTOMERS = 20;

function publicCustomer(p) {
  return {
    id_pelanggan: p.id_pelanggan,
    nama: p.nama,
    no_hp: p.no_hp ?? '',
    alamat: p.alamat ?? '',
    dibuat_pada: p.dibuat_pada ?? '',
  };
}

/** No. HP di sheet dibandingkan dalam bentuk ternormalisasi (jaga-jaga bila diisi manual). */
const storedPhone = (p) => normalizePhone(p.no_hp) || String(p.no_hp ?? '');

/**
 * Pola angka untuk mencari no. HP sebagian: '0812…' → '62812…', '+62…' → '62…', '812…' tetap
 * (cocok sebagai bagian dari '62812…'). Kurang dari 2 digit → tidak dicari di no. HP.
 */
function phonePattern(q) {
  const digits = q.replace(/\D/g, '');
  if (digits.length < MIN_QUERY) return null;
  return digits.startsWith('0') ? '62' + digits.slice(1) : digits;
}

function searchCustomers({ url, data }) {
  const q = (url.searchParams.get('q') ?? '').trim();
  if (q.length < MIN_QUERY) throw new HttpError(400, 'Kata kunci minimal 2 karakter');
  const nama = q.toLowerCase();
  const hp = phonePattern(q);
  const customers = data.Pelanggan.filter(
    (p) => String(p.nama ?? '').toLowerCase().includes(nama) || (hp && storedPhone(p).includes(hp)),
  )
    .slice(0, MAX_CUSTOMERS)
    .map(publicCustomer);
  return json({ customers });
}

function validAlamat(v) {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') throw new HttpError(400, 'Alamat harus berupa teks');
  if (v.trim().length > 200) throw new HttpError(400, 'Alamat maksimal 200 karakter');
  return v.trim();
}

async function createCustomer({ request, env, data }) {
  const body = await readJson(request);
  const nama = validNama(body.nama);
  const no_hp = normalizePhone(typeof body.no_hp === 'string' || typeof body.no_hp === 'number' ? body.no_hp : null);
  if (!no_hp) throw new HttpError(400, 'No. HP tidak valid');
  const alamat = validAlamat(body.alamat);

  const existing = data.Pelanggan.find((p) => storedPhone(p) === no_hp);
  if (existing) throw new HttpError(409, 'No. HP sudah terdaftar', { existing: publicCustomer(existing) });

  const row = {
    id_pelanggan: nextId('PLG', data.Pelanggan.map((p) => p.id_pelanggan)),
    nama,
    no_hp,
    alamat,
    dibuat_pada: nowJakarta(),
  };
  await appendRows(env, 'Pelanggan', [row]);
  return json(publicCustomer(row), 201);
}

// ---------------------------------------------------------------------------
// Handler: order (F-04, F-06, F-07, F-08)
// ---------------------------------------------------------------------------

const ORDER_SHEETS = ['Order', 'Detail_Order', 'Pelanggan', 'Layanan'];
const MAX_JENIS_BARANG = 100;

const byIdDetail = (a, b) => String(a.id_detail).localeCompare(String(b.id_detail));

/** Peta bantu untuk membentuk balasan order (nama pengguna, layanan, pelanggan). */
function lookups(data) {
  return {
    namaUser: new Map(data.Pengguna.map((u) => [u.id_pengguna, u.nama])),
    layanan: toLayananMap(data.Layanan),
    pelanggan: new Map(data.Pelanggan.map((p) => [p.id_pelanggan, p])),
  };
}

/**
 * BR-11: staf hanya melihat fee item yang ia kerjakan sendiri; owner melihat semua.
 * BR-17: fee treatment yang belum diambil siapa pun boleh dilihat semua (belum milik siapa-siapa).
 */
const canSeeFee = (viewer, id_teknisi) => viewer.peran === 'owner' || !id_teknisi || id_teknisi === viewer.id_pengguna;

function itemView(d, { namaUser, layanan }, viewer) {
  const view = {
    id_detail: d.id_detail,
    id_order: d.id_order,
    id_layanan: d.id_layanan,
    nama_layanan: layanan.get(d.id_layanan)?.nama_layanan ?? d.id_layanan,
    id_teknisi: d.id_teknisi || null,
    nama_teknisi: d.id_teknisi ? (namaUser.get(d.id_teknisi) ?? null) : null,
    id_barang: d.id_barang || d.id_detail, // baris lama tanpa id_barang = barang tersendiri
    jenis_barang: d.jenis_barang ?? '',
    harga: d.harga,
    fee_teknisi: d.fee_teknisi,
    foto_key: d.foto_key ?? '', // BR-15: foto per barang, tersimpan di treatment pertama barang itu
    status_kerja: statusKerja(d), // BR-16
  };
  if (!canSeeFee(viewer, d.id_teknisi)) delete view.fee_teknisi;
  return view;
}

function orderCore(o, lk) {
  return {
    id_order: o.id_order,
    tanggal_masuk: o.tanggal_masuk,
    id_pelanggan: o.id_pelanggan,
    id_penginput: o.id_penginput,
    id_pengantar: o.id_pengantar || null,
    nama_pengantar: o.id_pengantar ? (lk.namaUser.get(o.id_pengantar) ?? null) : null,
    jenis_antar: o.jenis_antar,
    subtotal: o.subtotal,
    ongkir: o.ongkir ?? 0,
    total: o.total,
    metode_bayar: o.metode_bayar,
    status: o.status,
    tanggal_selesai: o.tanggal_selesai ?? '',
    dibuat_pada: o.dibuat_pada,
  };
}

/** Baris untuk daftar: pelanggan ringkas + ringkasan item. */
function orderListView(o, details, lk, viewer) {
  const p = lk.pelanggan.get(o.id_pelanggan);
  const items = [...details].sort(byIdDetail);
  return {
    ...orderCore(o, lk),
    pelanggan: { id_pelanggan: o.id_pelanggan, nama: p?.nama ?? '', no_hp: p?.no_hp ?? '' },
    jumlah_item: items.length,
    jumlah_sudah: items.filter((d) => statusKerja(d) === STATUS_KERJA.SUDAH).length,
    jumlah_tersedia: items.filter((d) => !d.id_teknisi).length, // BR-17: belum diambil siapa pun
    jumlah_job_saya: items.filter((d) => isJobSaya(d, viewer)).length, // milik viewer, belum dikerjakan
    ringkasan_item: items.map((d) => lk.layanan.get(d.id_layanan)?.nama_layanan ?? d.id_layanan).join(', '),
  };
}

/** Balasan lengkap GET/PATCH /api/orders/:id. */
function orderDetailView(o, details, lk, viewer) {
  const p = lk.pelanggan.get(o.id_pelanggan);
  return {
    ...orderCore(o, lk),
    nama_penginput: lk.namaUser.get(o.id_penginput) ?? null,
    pelanggan: p ? publicCustomer(p) : null,
    items: [...details].sort(byIdDetail).map((d) => itemView(d, lk, viewer)),
  };
}

/** BR-17: treatment milik viewer yang belum ditandai Sudah. */
const isJobSaya = (d, viewer) => !!d.id_teknisi && d.id_teknisi === viewer.id_pengguna && statusKerja(d) !== STATUS_KERJA.SUDAH;
const JOB_FILTER = {
  tersedia: (d) => !d.id_teknisi,
  saya: isJobSaya,
};

const detailsOf = (data, id_order) => data.Detail_Order.filter((d) => d.id_order === id_order);

function findOrder(data, id) {
  const order = data.Order.find((o) => o.id_order === id);
  if (!order) throw new HttpError(404, 'Order tidak ditemukan');
  return order;
}

function validMetode(v) {
  if (!METODE_BAYAR.includes(v)) throw new HttpError(400, 'Metode bayar harus Cash atau QRIS');
  return v;
}

/** id pengguna aktif (teknisi/pengantar); `label` dipakai di pesan error. */
function activeUserId(users, id, label) {
  const u = typeof id === 'string' ? users.find((x) => x.id_pengguna === id.trim()) : null;
  if (!u || u.aktif !== true) throw new HttpError(400, `${label} tidak valid`);
  return u.id_pengguna;
}

function listOrders({ url, user, data }) {
  const q = url.searchParams;
  const status = q.get('status') || '';
  if (status && ![STATUS.PROSES, STATUS.SELESAI].includes(status)) throw new HttpError(400, 'Status harus Proses atau Selesai');
  const from = q.get('from') || '';
  const to = q.get('to') || '';
  if ((from && !isValidDate(from)) || (to && !isValidDate(to))) throw new HttpError(400, 'Tanggal harus berformat YYYY-MM-DD');
  const kata = (q.get('q') ?? '').trim().toLowerCase();
  const hp = /^[\d\s+\-()]+$/.test(kata) ? phonePattern(kata) : null; // q berisi huruf = bukan no. HP
  const saya = q.get('pengantar') === 'me';
  const job = q.get('job') || '';
  if (job && !JOB_FILTER[job]) throw new HttpError(400, 'Filter job harus tersedia atau saya');

  const lk = lookups(data);
  const perOrder = new Map();
  for (const d of data.Detail_Order) {
    if (!perOrder.has(d.id_order)) perOrder.set(d.id_order, []);
    perOrder.get(d.id_order).push(d);
  }

  const orders = data.Order.filter((o) => {
    if (status && o.status !== status) return false;
    if ((from || to) && !inRange(o.tanggal_masuk, from, to)) return false;
    if (saya && o.id_pengantar !== user.id_pengguna) return false;
    // BR-17: job hanya ada di order Proses
    if (job && (o.status !== STATUS.PROSES || !(perOrder.get(o.id_order) ?? []).some((d) => JOB_FILTER[job](d, user)))) return false;
    if (kata) {
      const p = lk.pelanggan.get(o.id_pelanggan);
      const cocok =
        String(o.id_order).toLowerCase().includes(kata) ||
        String(p?.nama ?? '').toLowerCase().includes(kata) ||
        (hp && p && storedPhone(p).includes(hp));
      if (!cocok) return false;
    }
    return true;
  })
    .sort(
      (a, b) =>
        String(b.dibuat_pada).localeCompare(String(a.dibuat_pada)) || String(b.id_order).localeCompare(String(a.id_order)),
    )
    .map((o) => orderListView(o, perOrder.get(o.id_order) ?? [], lk, user));
  return json({ orders });
}

function getOrder({ params, user, data }) {
  const order = findOrder(data, params.id);
  return json(orderDetailView(order, detailsOf(data, order.id_order), lookups(data), user));
}

function getNota({ params, data }) {
  const order = findOrder(data, params.id);
  const p = data.Pelanggan.find((x) => x.id_pelanggan === order.id_pelanggan);
  const text = buildNotaText(order, detailsOf(data, order.id_order), p, toLayananMap(data.Layanan));
  return json({ text, wa_url: buildWaUrl(p?.no_hp, text) });
}

async function createOrder({ request, env, user, data }) {
  const body = await readJson(request);
  const pelanggan = typeof body.id_pelanggan === 'string' ? data.Pelanggan.find((p) => p.id_pelanggan === body.id_pelanggan) : null;
  if (!pelanggan) throw new HttpError(400, 'Pelanggan tidak ditemukan');
  if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, 'Order minimal berisi 1 item');
  body.items.forEach((it, i) => {
    if (!it || typeof it !== 'object' || typeof it.id_layanan !== 'string' || !it.id_layanan) {
      throw new HttpError(400, `Item ${i + 1}: layanan wajib dipilih`);
    }
    const jb = it.jenis_barang;
    if (jb !== undefined && jb !== null && typeof jb !== 'string') throw new HttpError(400, `Item ${i + 1}: jenis barang harus teks`);
    if (String(jb ?? '').trim().length > MAX_JENIS_BARANG) {
      throw new HttpError(400, `Item ${i + 1}: jenis barang maksimal ${MAX_JENIS_BARANG} karakter`);
    }
    // BR-17: teknisi tidak ditunjuk saat input; teknisi mengambil job sendiri dari daftar order.
    if (it.id_teknisi !== undefined && it.id_teknisi !== null && it.id_teknisi !== '') {
      throw new HttpError(400, `Item ${i + 1}: teknisi tidak diisi saat input order, teknisi mengambil job sendiri`);
    }
  });
  const metode_bayar = validMetode(body.metode_bayar);
  if (body.ongkir !== undefined && body.ongkir !== null && !Number.isInteger(body.ongkir)) {
    throw new HttpError(400, 'Ongkir harus bilangan bulat ≥ 0');
  }

  // Harga & fee disalin dari sheet Layanan (BR-04); angka dari browser tidak dipakai.
  const calc = calcOrder(body.items, toLayananMap(data.Layanan), {
    jenis_antar: body.jenis_antar,
    ongkir: body.ongkir,
    id_pengantar: body.id_pengantar,
  });
  if (calc.id_pengantar) activeUserId(data.Pengguna, calc.id_pengantar, 'Pengantar');

  const id_order = nextId('PTL', data.Order.map((o) => o.id_order), todayJakarta());
  const dibuat_pada = nowJakarta();
  const orderRow = {
    id_order,
    tanggal_masuk: todayJakarta(),
    id_pelanggan: pelanggan.id_pelanggan,
    id_penginput: user.id_pengguna,
    id_pengantar: calc.id_pengantar,
    jenis_antar: calc.jenis_antar,
    subtotal: calc.subtotal,
    ongkir: calc.ongkir,
    total: calc.total,
    metode_bayar,
    status: STATUS.PROSES,
    tanggal_selesai: '',
    dibuat_pada,
  };
  const detailRows = calc.items.map((it, i) => ({
    id_detail: detailId(id_order, i + 1),
    id_order,
    id_layanan: it.id_layanan,
    id_teknisi: '',
    jenis_barang: it.jenis_barang,
    harga: it.harga,
    fee_teknisi: it.fee_teknisi,
    foto_key: '',
    id_barang: barangId(id_order, it.barang_ke),
    status_kerja: STATUS_KERJA.BELUM,
  }));

  // NFR-04: Order + Detail_Order dalam satu operasi tulis.
  reportCache.clear();
  await batchWrite(env, { append: { Order: [orderRow], Detail_Order: detailRows } });
  const finalId = await resolveDuplicateId(env, orderRow, detailRows);
  if (finalId !== id_order) {
    orderRow.id_order = finalId;
    detailRows.forEach((d, i) => {
      d.id_order = finalId;
      d.id_detail = detailId(finalId, i + 1);
      d.id_barang = finalId + d.id_barang.slice(id_order.length);
    });
  }

  const text = buildNotaText(orderRow, detailRows, pelanggan, toLayananMap(data.Layanan));
  return json(
    {
      id_order: finalId,
      subtotal: calc.subtotal,
      jenis_antar: calc.jenis_antar,
      ongkir: calc.ongkir,
      total: calc.total,
      items: detailRows.map((d) => ({
        id_detail: d.id_detail,
        id_barang: d.id_barang,
        harga: d.harga,
        ...(canSeeFee(user, d.id_teknisi) ? { fee_teknisi: d.fee_teknisi } : {}),
      })),
      wa_url: buildWaUrl(pelanggan.no_hp, text),
    },
    201,
  );
}

/**
 * PRD §10: setelah append, cek ulang id dobel (dua staf menyimpan bersamaan). Pembacaan ini
 * satu-satunya batchGet tambahan di POST. Jika ada baris lain ber-id sama yang lebih dulu
 * ditulis, order kita diganti id-nya menjadi '<id>-B' (beserta id detail). Mengembalikan id akhir.
 */
async function resolveDuplicateId(env, orderRow, detailRows) {
  const id = orderRow.id_order;
  const after = await batchGet(env, ['Order', 'Detail_Order']);
  const dups = after.Order.filter((o) => o.id_order === id);
  if (dups.length < 2) return id;
  const mine = dups.filter((o) => o.id_penginput === orderRow.id_penginput && o.dibuat_pada === orderRow.dibuat_pada).pop();
  if (!mine || mine._row === Math.min(...dups.map((o) => o._row))) return id; // kita yang lebih dulu

  const newId = `${id}-B`;
  const myDetails = after.Detail_Order.filter((d) => d.id_order === id).slice(-detailRows.length);
  await batchUpdate(env, [
    { sheet: 'Order', row: mine._row, values: { id_order: newId } },
    ...myDetails.map((d, i) => ({
      sheet: 'Detail_Order',
      row: d._row,
      values: {
        id_order: newId,
        id_detail: detailId(newId, i + 1),
        id_barang: newId + detailRows[i].id_barang.slice(id.length),
      },
    })),
  ]);
  return newId;
}

/**
 * PATCH order selama Proses: teknisi & status_kerja per treatment, pengantar, metode bayar.
 * F-08 + BR-16: staf hanya menandai treatment miliknya sudah/belum dikerjakan; menyelesaikan
 * order (setelah QA) dan membatalkan Selesai hanya oleh owner.
 */
async function updateOrder({ request, env, user, data, params }) {
  const order = findOrder(data, params.id);
  const body = await readJson(request);
  if (!['items', 'id_pengantar', 'metode_bayar', 'status'].some((k) => body[k] !== undefined)) {
    throw new HttpError(400, 'Tidak ada data yang diubah');
  }

  const isOwner = user.peran === 'owner';
  const wasSelesai = order.status === STATUS.SELESAI;
  if (wasSelesai && !isOwner) throw new HttpError(403, 'Order yang sudah Selesai hanya bisa diubah owner');
  if (body.status !== undefined && ![STATUS.PROSES, STATUS.SELESAI].includes(body.status)) {
    throw new HttpError(400, 'Status harus Proses atau Selesai');
  }
  const cancel = wasSelesai && body.status === STATUS.PROSES;
  const finish = !wasSelesai && body.status === STATUS.SELESAI;
  if (finish && !isOwner) throw new HttpError(403, 'Hanya owner yang bisa menyelesaikan order (setelah QA)');
  if (wasSelesai && body.status === STATUS.SELESAI) throw new HttpError(400, 'Order sudah Selesai');
  // Mengubah teknisi/pengantar pada order Selesai akan membuat Fee_Staf tidak sinkron.
  if (wasSelesai && !cancel) throw new HttpError(400, 'Batalkan status Selesai dulu sebelum mengubah data order');

  const orderValues = {};
  const myDetails = detailsOf(data, order.id_order);
  const detailValues = new Map(); // id_detail → { id_teknisi?, status_kerja? }

  if (body.items !== undefined) {
    if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, 'items harus berisi minimal 1 item');
    for (const it of body.items) {
      const d = it && typeof it.id_detail === 'string' ? myDetails.find((x) => x.id_detail === it.id_detail) : null;
      if (!d) throw new HttpError(400, 'Item bukan bagian dari order ini');
      const aksi = ['ambil', 'lepas', 'id_teknisi'].filter((k) => (k === 'id_teknisi' ? it[k] !== undefined : it[k] === true));
      if (aksi.length > 1) throw new HttpError(400, 'Pilih salah satu: ambil, lepas, atau id_teknisi');
      if (!aksi.length && it.status_kerja === undefined) {
        throw new HttpError(400, 'Item harus berisi ambil, lepas, id_teknisi, atau status_kerja');
      }
      const v = {};
      const lama = d.id_teknisi || '';
      let teknisi = lama;
      if (it.ambil === true) {
        // BR-17: teknisi = akun yang login, bukan dipilih dari dropdown.
        if (lama && lama !== user.id_pengguna) {
          throw new HttpError(409, `Job sudah diambil ${data.Pengguna.find((u) => u.id_pengguna === lama)?.nama ?? lama}`);
        }
        teknisi = user.id_pengguna;
      } else if (it.lepas === true) {
        if (lama !== user.id_pengguna) throw new HttpError(403, 'Hanya bisa melepas job milik sendiri');
        if (statusKerja(d) === STATUS_KERJA.SUDAH) throw new HttpError(400, 'Batalkan tanda sudah dikerjakan dulu sebelum melepas job');
        teknisi = '';
      } else if (it.id_teknisi !== undefined) {
        // BR-17: menunjuk/memindahkan teknisi hanya owner.
        if (!isOwner) throw new HttpError(403, 'Hanya owner yang bisa menunjuk teknisi; ambil job lewat tombol Ambil');
        teknisi = it.id_teknisi === null || it.id_teknisi === '' ? '' : activeUserId(data.Pengguna, it.id_teknisi, 'Teknisi');
      }
      if (teknisi !== lama) {
        v.id_teknisi = teknisi;
        // BR-16: ganti teknisi = pekerjaan dimulai ulang oleh orang baru.
        v.status_kerja = STATUS_KERJA.BELUM;
      }
      if (it.status_kerja !== undefined) {
        if (!Object.values(STATUS_KERJA).includes(it.status_kerja)) throw new HttpError(400, 'status_kerja harus Belum atau Sudah');
        if (!isOwner && teknisi !== user.id_pengguna) {
          throw new HttpError(403, 'Hanya teknisi treatment ini atau owner yang bisa mengubah status pengerjaannya');
        }
        if (it.status_kerja === STATUS_KERJA.SUDAH && !teknisi) throw new HttpError(400, 'Isi teknisi dulu sebelum menandai sudah dikerjakan');
        v.status_kerja = it.status_kerja;
      }
      detailValues.set(d.id_detail, v);
    }
  }
  if (body.id_pengantar !== undefined) {
    const err = validateDelivery({ jenis_antar: order.jenis_antar, ongkir: order.ongkir, id_pengantar: body.id_pengantar });
    if (err) throw new HttpError(400, err);
    if (typeof body.id_pengantar === 'string' && body.id_pengantar.trim()) {
      orderValues.id_pengantar = activeUserId(data.Pengguna, body.id_pengantar, 'Pengantar');
    }
  }
  if (body.metode_bayar !== undefined) orderValues.metode_bayar = validMetode(body.metode_bayar);

  const mergedDetails = myDetails.map((d) => (detailValues.has(d.id_detail) ? { ...d, ...detailValues.get(d.id_detail) } : d));
  const staleFees = data.Fee_Staf.filter((f) => f.id_order === order.id_order);
  const write = { append: {}, update: [], remove: [] };

  if (cancel) {
    Object.assign(orderValues, { status: STATUS.PROSES, tanggal_selesai: '' });
    write.remove.push(...staleFees.map((f) => ({ sheet: 'Fee_Staf', row: f._row })));
  } else if (finish) {
    assertSiapSelesai(mergedDetails); // RuleError → 400
    Object.assign(orderValues, { status: STATUS.SELESAI, tanggal_selesai: todayJakarta() });
    const feeRows = buildFeeRows({ ...order, ...orderValues }, mergedDetails); // RuleError → 400
    write.append.Fee_Staf = feeRows;
    write.remove.push(...staleFees.map((f) => ({ sheet: 'Fee_Staf', row: f._row }))); // sisa data lama, id fee akan bentrok
  }

  if (Object.keys(orderValues).length) write.update.push({ sheet: 'Order', row: order._row, values: orderValues });
  for (const d of myDetails) {
    const v = detailValues.get(d.id_detail);
    if (!v) continue;
    const berubah = Object.fromEntries(
      Object.entries(v).filter(([k, x]) => (k === 'status_kerja' ? x !== statusKerja(d) : x !== (d[k] || ''))),
    );
    if (Object.keys(berubah).length) write.update.push({ sheet: 'Detail_Order', row: d._row, values: berubah });
  }
  reportCache.clear();
  await batchWrite(env, write);

  return json(orderDetailView({ ...order, ...orderValues }, mergedDetails, lookups(data), user));
}

/**
 * DELETE /api/orders/:id — owner menghapus order yang salah input.
 * Hanya order `Proses`: order Selesai harus dibatalkan dulu (supaya angka laporan historis
 * tidak berubah tanpa sengaja, dan baris Fee_Staf ikut terhapus lewat alur Batalkan Selesai).
 * Satu tulis: Order + Detail_Order + Fee_Staf order itu (batchWrite mengirim remove dari
 * baris terbawah). Foto R2 dihapus setelahnya, best-effort: kalau gagal, order tetap terhapus.
 */
async function deleteOrder({ env, params, data }) {
  const order = findOrder(data, params.id);
  if (order.status === STATUS.SELESAI) {
    throw new HttpError(400, 'Batalkan status Selesai dulu sebelum menghapus order');
  }
  const details = detailsOf(data, order.id_order);
  const fees = data.Fee_Staf.filter((f) => f.id_order === order.id_order);

  await batchWrite(env, {
    remove: [
      ...fees.map((f) => ({ sheet: 'Fee_Staf', row: f._row })),
      ...details.map((d) => ({ sheet: 'Detail_Order', row: d._row })),
      { sheet: 'Order', row: order._row },
    ],
  });
  reportCache.clear();

  // Foto milik order ini tidak dipakai lagi. Kegagalan hapus tidak membatalkan penghapusan order.
  if (env.FOTO) {
    await Promise.all(
      details
        .map((d) => d.foto_key)
        .filter(Boolean)
        .map((key) => env.FOTO.delete(key).catch(() => {})),
    );
  }

  return json({ ok: true, id_order: order.id_order });
}

// ---------------------------------------------------------------------------
// Pengeluaran, fee saya, laporan (PRD F-09 s.d. F-12)
// ---------------------------------------------------------------------------

/** Cache laporan di memori isolate: kunci 'from|to' → { at, value }. Dikosongkan saat ada tulis order/pengeluaran. */
const REPORT_TTL_MS = 5 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const reportCache = new Map();

/** Periode dari ?from=&to= (default bulan ini WIB). */
function periodFrom(url) {
  const def = monthRangeJakarta();
  const from = url.searchParams.get('from') || def.from;
  const to = url.searchParams.get('to') || def.to;
  if (!isValidDate(from) || !isValidDate(to)) throw new HttpError(400, 'Tanggal harus berformat YYYY-MM-DD');
  if (from > to) throw new HttpError(400, 'Tanggal awal tidak boleh setelah tanggal akhir');
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 >= MAX_RANGE_DAYS) {
    throw new HttpError(400, `Periode maksimal ${MAX_RANGE_DAYS} hari`);
  }
  return { from, to };
}

function expenseView(e, namaUser) {
  return {
    id_pengeluaran: e.id_pengeluaran,
    tanggal: e.tanggal,
    kategori: e.kategori,
    nominal: Number(e.nominal) || 0,
    keterangan: e.keterangan ?? '',
    id_pencatat: e.id_pencatat,
    nama_pencatat: namaUser.get(e.id_pencatat) ?? null,
    dibuat_pada: e.dibuat_pada ?? '',
  };
}

function listExpenses({ url, user, data }) {
  const { from, to } = periodFrom(url);
  const namaUser = new Map(data.Pengguna.map((u) => [u.id_pengguna, u.nama]));
  const expenses = data.Pengeluaran.filter((e) => inRange(e.tanggal, from, to))
    .filter((e) => user.peran === 'owner' || e.id_pencatat === user.id_pengguna)
    .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)) || String(b.id_pengeluaran).localeCompare(String(a.id_pengeluaran)))
    .map((e) => expenseView(e, namaUser));
  return json({ from, to, kategori: KATEGORI_PENGELUARAN, expenses });
}

async function createExpense({ request, env, user, data }) {
  const body = await readJson(request);
  if (!KATEGORI_PENGELUARAN.includes(body.kategori)) throw new HttpError(400, 'Kategori tidak valid');
  if (!Number.isInteger(body.nominal) || body.nominal <= 0) throw new HttpError(400, 'Nominal harus bilangan bulat lebih dari 0');
  let tanggal = todayJakarta();
  if (body.tanggal !== undefined && body.tanggal !== null && body.tanggal !== '') {
    if (!isValidDate(body.tanggal)) throw new HttpError(400, 'Tanggal tidak valid');
    tanggal = body.tanggal;
  }
  const ket = body.keterangan;
  if (ket !== undefined && ket !== null && typeof ket !== 'string') throw new HttpError(400, 'Keterangan harus teks');
  if (String(ket ?? '').trim().length > 200) throw new HttpError(400, 'Keterangan maksimal 200 karakter');

  const row = {
    id_pengeluaran: nextId('EXP', data.Pengeluaran.map((e) => e.id_pengeluaran), tanggal),
    tanggal,
    kategori: body.kategori,
    nominal: body.nominal,
    keterangan: String(ket ?? '').trim(),
    id_pencatat: user.id_pengguna,
    dibuat_pada: nowJakarta(),
  };
  reportCache.clear();
  await appendRows(env, 'Pengeluaran', [row]);
  return json(expenseView(row, new Map([[user.id_pengguna, user.nama]])), 201);
}

function myFees({ url, user, data }) {
  const { from, to } = periodFrom(url);
  const rows = data.Fee_Staf.filter((f) => f.id_pengguna === user.id_pengguna && inRange(f.tanggal, from, to))
    .sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)) || String(a.id_fee).localeCompare(String(b.id_fee)));
  const sum = (jenis) => rows.filter((f) => f.jenis === jenis).reduce((s, f) => s + (Number(f.nominal) || 0), 0);
  const total_fee = sum('fee');
  const total_ongkir = sum('ongkir');
  return json({
    from,
    to,
    total_fee,
    total_ongkir,
    total: total_fee + total_ongkir,
    rincian: rows.map((f) => ({ id_fee: f.id_fee, id_order: f.id_order, jenis: f.jenis, nominal: Number(f.nominal) || 0, tanggal: f.tanggal })),
  });
}

const REPORT_SHEETS = ['Order', 'Detail_Order', 'Fee_Staf', 'Pengeluaran', 'Layanan'];

// Cache hit → hanya sheet Pengguna yang dibaca (untuk cek sesi).
function reportSheets({ url }) {
  try {
    const { from, to } = periodFrom(url);
    const hit = reportCache.get(`${from}|${to}`);
    if (hit && Date.now() - hit.at < REPORT_TTL_MS) return [];
  } catch {
    /* periode salah: biarkan handler membalas 400 */
  }
  return REPORT_SHEETS;
}

function getReports({ url, data }) {
  const { from, to } = periodFrom(url);
  const key = `${from}|${to}`;
  const hit = reportCache.get(key);
  if (hit && Date.now() - hit.at < REPORT_TTL_MS) return json(hit.value);
  const value = calcSummary(data, from, to);
  reportCache.set(key, { at: Date.now(), value });
  return json(value);
}

function getReportExport({ url, data }) {
  const { from, to } = periodFrom(url);
  return json({ periode: { from, to }, sheets: buildExportSheets(data, from, to) });
}

// ---------------------------------------------------------------------------
// Tabel route
// ---------------------------------------------------------------------------

// [method, pola path (tanpa awalan /api/), handler]
// ---------------------------------------------------------------------------
// Foto (R2) — PRD F-05, §11
// ---------------------------------------------------------------------------

const MAX_FOTO_BYTES = 1024 * 1024; // 1 MB
const FOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const FOTO_KEY_RE = /^orders\/[A-Za-z0-9-]+\/[A-Za-z0-9-]+\.jpg$/;

/** Tipe gambar asli dari byte awal (jangan percaya Content-Type dari browser). */
function sniffImage(buf) {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  const tag = (i, t) => [...t].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (tag(0, 'RIFF') && tag(8, 'WEBP')) return 'image/webp';
  return null;
}

async function uploadFoto({ request, env, url, user, data }) {
  if (!env.FOTO) throw new HttpError(500, 'Penyimpanan foto belum dikonfigurasi');
  const idOrder = url.searchParams.get('order') || '';
  const idDetail = url.searchParams.get('detail') || '';
  if (!idOrder || !idDetail) throw new HttpError(400, 'Parameter order dan detail wajib diisi');

  const len = Number(request.headers.get('Content-Length'));
  if (len > MAX_FOTO_BYTES + 64 * 1024) throw new HttpError(400, 'Ukuran foto maksimal 1 MB');

  const row = data.Detail_Order.find((d) => d.id_detail === idDetail && d.id_order === idOrder);
  if (!row) throw new HttpError(400, 'Item tidak ditemukan pada order ini');
  const order = data.Order.find((o) => o.id_order === idOrder);
  if (order && order.status === STATUS.SELESAI && user.peran !== 'owner') {
    throw new HttpError(403, 'Order yang sudah Selesai hanya bisa diubah owner');
  }

  let file;
  try {
    file = (await request.formData()).get('file');
  } catch {
    throw new HttpError(400, 'Format unggahan tidak valid (harus multipart/form-data)');
  }
  if (!file || typeof file === 'string') throw new HttpError(400, 'File foto wajib diisi (field "file")');
  if (!FOTO_TYPES.includes(file.type)) throw new HttpError(400, 'Format foto harus JPG, PNG, atau WEBP');
  if (file.size > MAX_FOTO_BYTES) throw new HttpError(400, 'Ukuran foto maksimal 1 MB');
  if (file.size === 0) throw new HttpError(400, 'File foto kosong');

  const bytes = await file.arrayBuffer();
  const type = sniffImage(bytes);
  if (!type) throw new HttpError(400, 'Isi file bukan gambar JPG, PNG, atau WEBP');

  // BR-15: foto per barang → disimpan di treatment pertama (id_detail terkecil) milik barang itu.
  const sebarang = row.id_barang
    ? data.Detail_Order.filter((d) => d.id_order === idOrder && d.id_barang === row.id_barang).sort(byIdDetail)
    : [row];
  const target = sebarang[0];
  const foto_key = `orders/${idOrder}/${target.id_detail}.jpg`;
  await env.FOTO.put(foto_key, bytes, { httpMetadata: { contentType: type } });
  await batchUpdate(env, [{ sheet: 'Detail_Order', row: target._row, values: { foto_key } }]);
  return json({ foto_key, id_detail: target.id_detail });
}

async function getFoto({ env, params }) {
  if (!env.FOTO) throw new HttpError(500, 'Penyimpanan foto belum dikonfigurasi');
  const key = params.rest;
  if (!FOTO_KEY_RE.test(key)) throw new HttpError(404, 'Foto tidak ditemukan');
  const obj = await env.FOTO.get(key);
  if (!obj) throw new HttpError(404, 'Foto tidak ditemukan');
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

const routes = [
  ['POST', 'login', login],
  ['POST', 'logout', logout],
  ['GET', 'me', requireAuth(me)],

  ['GET', 'services', requireAuth(listServices, { sheets: ['Layanan'] })],
  ['POST', 'services', requireRole('owner', createService, { sheets: ['Layanan'] })],
  ['PATCH', 'services/:id', requireRole('owner', updateService, { sheets: ['Layanan'] })],

  ['GET', 'customers', requireAuth(searchCustomers, { sheets: ['Pelanggan'] })],
  ['POST', 'customers', requireAuth(createCustomer, { sheets: ['Pelanggan'] })],

  ['GET', 'orders', requireAuth(listOrders, { sheets: ORDER_SHEETS })],
  ['POST', 'orders', requireAuth(createOrder, { sheets: ORDER_SHEETS })],
  ['GET', 'orders/:id', requireAuth(getOrder, { sheets: ORDER_SHEETS })],
  ['PATCH', 'orders/:id', requireAuth(updateOrder, { sheets: [...ORDER_SHEETS, 'Fee_Staf'] })],
  ['DELETE', 'orders/:id', requireRole('owner', deleteOrder, { sheets: ['Order', 'Detail_Order', 'Fee_Staf'] })],
  ['GET', 'orders/:id/nota', requireAuth(getNota, { sheets: ORDER_SHEETS })],

  ['POST', 'upload', requireAuth(uploadFoto, { sheets: ['Order', 'Detail_Order'] })],
  ['GET', 'foto/*', requireAuth(getFoto)],

  ['GET', 'expenses', requireAuth(listExpenses, { sheets: ['Pengeluaran'] })],
  ['POST', 'expenses', requireAuth(createExpense, { sheets: ['Pengeluaran'] })],

  ['GET', 'fees/me', requireAuth(myFees, { sheets: ['Fee_Staf'] })],

  ['GET', 'reports', requireRole('owner', getReports, { sheets: reportSheets })],
  ['GET', 'reports/export', requireRole('owner', getReportExport, { sheets: [...REPORT_SHEETS, 'Pelanggan'] })],

  ['GET', 'staff', requireAuth(listStaff)],
  ['GET', 'users', requireRole('owner', listUsers)],
  ['POST', 'users', requireRole('owner', createUser)],
  ['PATCH', 'users/:id', requireRole('owner', updateUser)],
];

// Cocokkan path dengan pola. ':x' = satu segmen, '*' di akhir = sisa path (untuk kunci foto).
function matchPath(pattern, path) {
  const p = pattern.split('/');
  const s = path.split('/');
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '*') {
      const rest = s.slice(i).join('/');
      if (!rest) return null;
      params.rest = rest;
      return params;
    }
    if (i >= s.length) return null;
    if (p[i].startsWith(':')) {
      try {
        params[p[i].slice(1)] = decodeURIComponent(s[i]);
      } catch {
        return null; // %-encoding rusak → 404
      }
    } else if (p[i] !== s[i]) return null;
  }
  return p.length === s.length ? params : null;
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');

  let pathFound = false;
  for (const [method, pattern, handler] of routes) {
    const params = matchPath(pattern, path);
    if (!params) continue;
    pathFound = true;
    if (method !== request.method) continue;
    try {
      return await handler({ ...context, url, params });
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
      if (err instanceof RuleError) return json({ error: err.message }, 400);
      console.error(err);
      return json({ error: 'Terjadi kesalahan di server' }, 500);
    }
  }
  if (pathFound) return json({ error: 'Metode tidak diizinkan' }, 405);
  return json({ error: 'Endpoint tidak ditemukan' }, 404);
}
