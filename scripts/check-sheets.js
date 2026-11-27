// Tes koneksi: batchGet(['Layanan','Pengguna']) harus memakai tepat 1 request ke Sheets API.
// Jalankan: npm run check:sheets
import { loadDevVars } from './devvars.js';
import { batchGet, getAccessToken } from '../server/sheets.js';

const env = loadDevVars();
await getAccessToken(env); // ambil token dulu agar tidak ikut terhitung

const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (url, init) => {
  if (String(url).startsWith('https://sheets.googleapis.com/')) calls.push(String(url));
  return realFetch(url, init);
};

const data = await batchGet(env, ['Layanan', 'Pengguna']);
globalThis.fetch = realFetch;

console.log(`Request ke Sheets API: ${calls.length}`);
console.log(`Layanan : ${data.Layanan.length} baris, contoh:`, data.Layanan[0]);
console.log(
  `Pengguna: ${data.Pengguna.length} baris:`,
  data.Pengguna.map(({ password_hash, ...u }) => u),
);
if (calls.length !== 1) {
  console.error('GAGAL: batchGet harus tepat 1 request.');
  process.exit(1);
}
console.log('OK');
