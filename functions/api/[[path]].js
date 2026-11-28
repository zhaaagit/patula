// Router catch-all untuk semua endpoint /api/* (PRD §11).
// Pola: withAuth(handler, { role, sheets }) → cek token → 1 batchGet (Pengguna + sheet yang
// dibutuhkan handler) → pengguna harus aktif → cek peran → handler({ ..., user, data }).
// Endpoint yang belum dibuat membalas 501 (diisi bertahap, Tahap 6–8).

import { batchGet, batchUpdate, appendRows } from '../../server/sheets.js';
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
import { RuleError, nextId, normalizePhone, feeDefault, nowJakarta } from '../../server/rules.js';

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

const notImplemented = () => json({ error: 'Endpoint belum dibuat' }, 501);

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
    const data = await batchGet(ctx.env, ['Pengguna', ...sheets.filter((s) => s !== 'Pengguna')]);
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
// Tabel route
// ---------------------------------------------------------------------------

// [method, pola path (tanpa awalan /api/), handler]
const routes = [
  ['POST', 'login', login],
  ['POST', 'logout', logout],
  ['GET', 'me', requireAuth(me)],

  ['GET', 'services', requireAuth(listServices, { sheets: ['Layanan'] })],
  ['POST', 'services', requireRole('owner', createService, { sheets: ['Layanan'] })],
  ['PATCH', 'services/:id', requireRole('owner', updateService, { sheets: ['Layanan'] })],

  ['GET', 'customers', requireAuth(searchCustomers, { sheets: ['Pelanggan'] })],
  ['POST', 'customers', requireAuth(createCustomer, { sheets: ['Pelanggan'] })],

  ['GET', 'orders', notImplemented],
  ['POST', 'orders', notImplemented],
  ['GET', 'orders/:id', notImplemented],
  ['PATCH', 'orders/:id', notImplemented],
  ['GET', 'orders/:id/nota', notImplemented],

  ['POST', 'upload', notImplemented],
  ['GET', 'foto/*', notImplemented],

  ['GET', 'expenses', notImplemented],
  ['POST', 'expenses', notImplemented],

  ['GET', 'fees/me', notImplemented],

  ['GET', 'reports', notImplemented],
  ['GET', 'reports/export', notImplemented],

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
