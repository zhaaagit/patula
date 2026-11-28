// Router catch-all untuk semua endpoint /api/* (PRD §11).
// Pola: withAuth(handler, { role, sheets }) → cek token → 1 batchGet (Pengguna + sheet yang
// dibutuhkan handler) → pengguna harus aktif → cek peran → handler({ ..., user, data }).
// Endpoint yang belum dibuat membalas 501 (diisi bertahap, Tahap 5–8).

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
import { RuleError, nextId, normalizePhone } from '../../server/rules.js';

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
// Tabel route
// ---------------------------------------------------------------------------

// [method, pola path (tanpa awalan /api/), handler]
const routes = [
  ['POST', 'login', login],
  ['POST', 'logout', logout],
  ['GET', 'me', requireAuth(me)],

  ['GET', 'services', notImplemented],
  ['POST', 'services', notImplemented],
  ['PATCH', 'services/:id', notImplemented],

  ['GET', 'customers', notImplemented],
  ['POST', 'customers', notImplemented],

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
