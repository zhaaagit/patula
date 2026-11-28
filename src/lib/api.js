// Wrapper fetch ke /api (kontrak lengkap: API.md).
// Jika VITE_MOCK=1, semua fungsi memakai data tiruan dari ./mock.js
// (dimuat dinamis, jadi tidak ikut bundle produksi).

const MOCK = import.meta.env.VITE_MOCK === '1';

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 400, 401, 403, 404, 409, 500, ...
    this.data = data; // isi JSON lengkap, mis. { error, existing } pada 409
  }
}

let mockModule;
async function mock(name, ...args) {
  mockModule ??= await import('./mock.js');
  return mockModule[name](...args);
}

function qs(params = {}) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') s.set(k, v);
  }
  const str = s.toString();
  return str ? `?${str}` : '';
}

async function request(method, path, body) {
  const opts = { method, credentials: 'include', headers: {} };
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api/${path}`, opts);
  } catch {
    throw new ApiError(0, 'Tidak dapat terhubung ke server. Periksa koneksi internet.');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && path !== 'login') {
    // Sesi habis: AuthProvider (src/lib/auth.jsx) mengembalikan pengguna ke /login.
    window.dispatchEvent(new Event('patula:unauthorized'));
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `Terjadi kesalahan (${res.status})`, data);
  }
  return data;
}

// ---------- Auth ----------
export const login = (username, password) =>
  MOCK ? mock('login', username, password) : request('POST', 'login', { username, password });
export const logout = () => (MOCK ? mock('logout') : request('POST', 'logout'));
export const getMe = () => (MOCK ? mock('getMe') : request('GET', 'me'));

// ---------- Layanan ----------
/** @param {{all?: boolean}} [opts] all=true (owner) termasuk layanan nonaktif */
export const getServices = ({ all = false } = {}) =>
  MOCK ? mock('getServices', { all }) : request('GET', `services${qs({ all: all ? 1 : '' })}`);
export const createService = (data) =>
  MOCK ? mock('createService', data) : request('POST', 'services', data);
export const updateService = (id, data) =>
  MOCK ? mock('updateService', id, data) : request('PATCH', `services/${encodeURIComponent(id)}`, data);

// ---------- Pelanggan ----------
export const searchCustomers = (q) =>
  MOCK ? mock('searchCustomers', q) : request('GET', `customers${qs({ q })}`);
export const createCustomer = (data) =>
  MOCK ? mock('createCustomer', data) : request('POST', 'customers', data);

// ---------- Order ----------
/** @param {{status?, from?, to?, q?, pengantar?: 'me'}} [filter] */
export const getOrders = (filter = {}) =>
  MOCK ? mock('getOrders', filter) : request('GET', `orders${qs(filter)}`);
export const getOrder = (id) =>
  MOCK ? mock('getOrder', id) : request('GET', `orders/${encodeURIComponent(id)}`);
export const createOrder = (data) =>
  MOCK ? mock('createOrder', data) : request('POST', 'orders', data);
export const updateOrder = (id, data) =>
  MOCK ? mock('updateOrder', id, data) : request('PATCH', `orders/${encodeURIComponent(id)}`, data);
export const getNota = (id) =>
  MOCK ? mock('getNota', id) : request('GET', `orders/${encodeURIComponent(id)}/nota`);

// ---------- Foto ----------
/** @param {Blob} file sudah dikompres (src/lib/compressImage.js, Tahap 7) */
export function uploadFoto(idOrder, idDetail, file) {
  if (MOCK) return mock('uploadFoto', idOrder, idDetail, file);
  const fd = new FormData();
  fd.append('file', file, `${idDetail}.jpg`);
  return request('POST', `upload${qs({ order: idOrder, detail: idDetail })}`, fd);
}
/** URL untuk <img src>. Kunci foto dipakai apa adanya (berisi '/'). */
export const fotoUrl = (fotoKey) => (fotoKey ? `/api/foto/${fotoKey}` : null);

// ---------- Pengeluaran ----------
export const getExpenses = (filter = {}) =>
  MOCK ? mock('getExpenses', filter) : request('GET', `expenses${qs(filter)}`);
export const createExpense = (data) =>
  MOCK ? mock('createExpense', data) : request('POST', 'expenses', data);

// ---------- Fee saya ----------
export const getMyFees = (filter = {}) =>
  MOCK ? mock('getMyFees', filter) : request('GET', `fees/me${qs(filter)}`);

// ---------- Laporan (owner) ----------
export const getReports = (filter = {}) =>
  MOCK ? mock('getReports', filter) : request('GET', `reports${qs(filter)}`);
/** JSON untuk ekspor; file .xlsx dibuat di browser oleh src/lib/exportXlsx.js (Tahap 8). */
export const getReportExport = (filter = {}) =>
  MOCK ? mock('getReportExport', filter) : request('GET', `reports/export${qs(filter)}`);

// ---------- Daftar teknisi/pengantar (semua peran) ----------
/** Pengguna aktif { id_pengguna, nama, peran } untuk dropdown teknisi & pengantar. */
export const getStaff = () => (MOCK ? mock('getStaff') : request('GET', 'staff'));

// ---------- Pengguna (owner) ----------
export const getUsers = () => (MOCK ? mock('getUsers') : request('GET', 'users'));
export const createUser = (data) => (MOCK ? mock('createUser', data) : request('POST', 'users', data));
export const updateUser = (id, data) =>
  MOCK ? mock('updateUser', id, data) : request('PATCH', `users/${encodeURIComponent(id)}`, data);
