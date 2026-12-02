// Wrapper fetch ke /api (kontrak lengkap: API.md).
// Jika VITE_MOCK=1, semua fungsi memakai data tiruan dari ./mock.js
// (dimuat dinamis, jadi tidak ikut bundle produksi).
//
// Cache GET (Tahap 11, NFR-02): setiap endpoint baca menyimpan hasilnya sebentar
// di memori (TTL di bawah). Tujuannya agar kembali ke halaman yang baru dibuka
// tidak perlu menunggu Google Sheets (±0,5 s) lagi. Setiap request tulis
// mengosongkan seluruh cache, jadi data yang tampil setelah menyimpan selalu baru.

const MOCK = import.meta.env.VITE_MOCK === '1';

/** Umur cache per jenis data (ms). Data yang jarang berubah boleh lebih lama. */
const TTL = {
  pendek: 15_000, // daftar order, pengeluaran, fee, laporan
  sedang: 30_000, // detail order, nota, hasil pencarian pelanggan
  panjang: 60_000, // layanan, pengguna/staf (ikut dikosongkan setiap ada tulis)
};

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

// ---------------------------------------------------------------------------
// Cache GET
// ---------------------------------------------------------------------------

const cache = new Map(); // path → { at, data }
const inflight = new Map(); // path → Promise (cegah request dobel di waktu bersamaan)
let generasi = 0; // naik setiap tulis, agar GET lama tidak menimpa cache dengan data usang

/** Kosongkan seluruh cache. Dipanggil setiap ada request tulis. */
export function clearCache() {
  generasi += 1;
  cache.clear();
  inflight.clear();
}

/**
 * GET dengan cache. `ttl` dalam ms (0 = jangan cache).
 * Selama umur data < ttl, hasil diambil dari memori tanpa request.
 * Permintaan yang sama saat masih berjalan digabung jadi satu fetch, sehingga
 * prefetch saat hover dan pemanggilan dari halaman tidak menghasilkan dua request.
 */
async function get(path, ttl) {
  const hit = ttl ? cache.get(path) : null;
  if (hit && Date.now() - hit.at < ttl) return hit.data;

  const jalan = inflight.get(path);
  if (jalan) return jalan;

  const mulai = generasi;
  const janji = request('GET', path)
    .then((data) => {
      // Abaikan hasil yang dimulai sebelum ada tulis: isinya bisa sudah usang.
      if (ttl && mulai === generasi) cache.set(path, { at: Date.now(), data });
      return data;
    })
    .finally(() => {
      // `finally` tidak menghapus entri dari request lain yang sudah menggantikannya.
      if (inflight.get(path) === janji) inflight.delete(path);
    });
  inflight.set(path, janji);
  return janji;
}

/** Semua tulis lewat sini agar cache ikut dikosongkan (juga saat gagal, mis. 409). */
async function write(method, path, body) {
  try {
    return await request(method, path, body);
  } finally {
    clearCache();
  }
}

// ---------- Auth ----------
export const login = (username, password) =>
  MOCK ? mock('login', username, password) : write('POST', 'login', { username, password });
export const logout = () => (MOCK ? mock('logout') : write('POST', 'logout'));
export const getMe = () => (MOCK ? mock('getMe') : get('me', TTL.panjang));

// ---------- Layanan ----------
/** @param {{all?: boolean}} [opts] all=true (owner) termasuk layanan nonaktif */
export const getServices = ({ all = false } = {}) =>
  MOCK
    ? mock('getServices', { all })
    : get(`services${qs({ all: all ? 1 : '' })}`, TTL.panjang);
export const createService = (data) =>
  MOCK ? mock('createService', data) : write('POST', 'services', data);
export const updateService = (id, data) =>
  MOCK ? mock('updateService', id, data) : write('PATCH', `services/${encodeURIComponent(id)}`, data);

// ---------- Pelanggan ----------
export const searchCustomers = (q) =>
  MOCK ? mock('searchCustomers', q) : get(`customers${qs({ q })}`, TTL.sedang);
export const createCustomer = (data) =>
  MOCK ? mock('createCustomer', data) : write('POST', 'customers', data);

// ---------- Order ----------
/** @param {{status?, from?, to?, q?, pengantar?: 'me'}} [filter] */
export const getOrders = (filter = {}) =>
  MOCK ? mock('getOrders', filter) : get(`orders${qs(filter)}`, TTL.pendek);
export const getOrder = (id) =>
  MOCK ? mock('getOrder', id) : get(`orders/${encodeURIComponent(id)}`, TTL.sedang);
export const createOrder = (data) =>
  MOCK ? mock('createOrder', data) : write('POST', 'orders', data);
export const updateOrder = (id, data) =>
  MOCK ? mock('updateOrder', id, data) : write('PATCH', `orders/${encodeURIComponent(id)}`, data);
/** Hapus order salah input (owner saja, hanya order Proses). */
export const deleteOrder = (id) =>
  MOCK ? mock('deleteOrder', id) : write('DELETE', `orders/${encodeURIComponent(id)}`);
export const getNota = (id) =>
  MOCK ? mock('getNota', id) : get(`orders/${encodeURIComponent(id)}/nota`, TTL.sedang);

// ---------- Foto ----------
/** @param {Blob} file sudah dikompres (src/lib/compressImage.js, Tahap 7) */
export function uploadFoto(idOrder, idDetail, file) {
  if (MOCK) return mock('uploadFoto', idOrder, idDetail, file);
  const fd = new FormData();
  fd.append('file', file, `${idDetail}.jpg`);
  return write('POST', `upload${qs({ order: idOrder, detail: idDetail })}`, fd);
}
/** URL untuk <img src>. Kunci foto dipakai apa adanya (berisi '/'). */
export const fotoUrl = (fotoKey) => (fotoKey ? `/api/foto/${fotoKey}` : null);

// ---------- Pengeluaran ----------
export const getExpenses = (filter = {}) =>
  MOCK ? mock('getExpenses', filter) : get(`expenses${qs(filter)}`, TTL.pendek);
export const createExpense = (data) =>
  MOCK ? mock('createExpense', data) : write('POST', 'expenses', data);

// ---------- Fee saya ----------
export const getMyFees = (filter = {}) =>
  MOCK ? mock('getMyFees', filter) : get(`fees/me${qs(filter)}`, TTL.pendek);

// ---------- Laporan (owner) ----------
export const getReports = (filter = {}) =>
  MOCK ? mock('getReports', filter) : get(`reports${qs(filter)}`, TTL.pendek);
/** JSON untuk ekspor; file .xlsx dibuat di browser oleh src/lib/exportXlsx.js (Tahap 8). */
export const getReportExport = (filter = {}) =>
  MOCK ? mock('getReportExport', filter) : get(`reports/export${qs(filter)}`, 0);

// ---------- Daftar teknisi/pengantar (semua peran) ----------
/** Pengguna aktif { id_pengguna, nama, peran } untuk dropdown teknisi & pengantar. */
export const getStaff = () => (MOCK ? mock('getStaff') : get('staff', TTL.panjang));

// ---------- Pengguna (owner) ----------
export const getUsers = () => (MOCK ? mock('getUsers') : get('users', TTL.panjang));
export const createUser = (data) => (MOCK ? mock('createUser', data) : write('POST', 'users', data));
export const updateUser = (id, data) =>
  MOCK ? mock('updateUser', id, data) : write('PATCH', `users/${encodeURIComponent(id)}`, data);
