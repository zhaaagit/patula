// Prefetch saat menu di-hover/di-fokus (Tahap 11, NFR-02).
// Tujuannya: saat menu benar-benar diklik, chunk halaman dan datanya sudah siap,
// jadi perpindahan halaman terasa langsung. Semua kegagalan diabaikan diam-diam —
// ini murni optimasi, bukan bagian dari alur yang boleh menampilkan error.

import { getExpenses, getMyFees, getOrders, getReports, getServices, getUsers } from '../../lib/api.js';

const dimuat = new Map(); // path → Promise chunk (sekali per sesi)

/** Muat chunk halaman (hanya untuk halaman yang di-lazy). */
function muatChunk(path) {
  if (!dimuat.has(path)) dimuat.set(path, import('../../pages/Dashboard.jsx'));
  return dimuat.get(path);
}

/** Ambil data awal halaman tanpa menampilkan apa pun. */
const muatData = {
  '/orders': () => getOrders({ status: 'Proses' }),
  '/expenses': () => getExpenses(),
  '/fees': () => getMyFees(),
  '/dashboard': () => getReports(),
  '/services': () => getServices({ all: true }),
  '/users': () => getUsers(),
};

/** Panggil saat menu di-hover/di-fokus/di-sentuh. Aman dipanggil berkali-kali. */
export function prefetch(path) {
  if (path === '/dashboard') muatChunk(path).catch(() => {});
  const data = muatData[path];
  if (data) Promise.resolve().then(data).catch(() => {});
}
