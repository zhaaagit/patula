// Seed Google Sheets: 7 sheet + header PRD §10, 42 layanan Lampiran A, akun USR-01..USR-03.
// Aman dijalankan ulang: sheet/baris yang sudah ada tidak diduplikasi atau ditimpa.
//
// Pakai: npm run seed -- <password_owner> <password_staf1> <password_staf2>
// (password hanya diperlukan untuk akun yang belum ada di sheet Pengguna)

import { loadDevVars } from './devvars.js';
import { ensureSheets, batchGet, batchWrite } from '../server/sheets.js';
import { hashPassword } from '../server/auth.js';

// Lampiran A — [nama_layanan, harga, fee_teknisi]; id LAY-001 s.d. LAY-042 sesuai urutan.
const LAYANAN = [
  ['Fast Clean', 20000, 6000],
  ['Fast Clean White', 25000, 7500],
  ['Deep Clean', 30000, 9000],
  ['Deep Clean White', 35000, 10500],
  ['Deep Clean Express', 45000, 13500],
  ['Deep Clean Express White', 50000, 15000],
  ['Deep Clean Flatshoes', 20000, 6000],
  ['Deep Clean Bag Small', 20000, 6000],
  ['Deep Clean Bag Big', 35000, 10500],
  ['Deep Clean Topi', 20000, 6000],
  ['Deep Clean Sandal', 20000, 6000],
  ['Unyellowing', 40000, 12000],
  ['Suede Treatment 30', 30000, 9000],
  ['Suede Treatment 50', 50000, 15000],
  ['Suede Treatment 80', 80000, 24000],
  ['Suede Treatment 100', 100000, 30000],
  ['Suede Treatment 120', 120000, 36000],
  ['Suede Treatment 150', 150000, 45000],
  ['Repaint 30', 30000, 9000],
  ['Repaint 50', 50000, 15000],
  ['Repaint 80', 80000, 24000],
  ['Repaint 100', 100000, 30000],
  ['Repaint 120', 120000, 36000],
  ['Repaint 150', 150000, 45000],
  ['Suede Re-Dye 50', 50000, 15000],
  ['Suede Re-Dye 80', 80000, 24000],
  ['Suede Re-Dye 100', 100000, 30000],
  ['Suede Re-Dye 150', 150000, 45000],
  ['Suede Re-Dye 180', 180000, 54000],
  ['Suede Re-Dye 200', 200000, 60000],
  ['Suede Re-Dye 250', 250000, 75000],
  ['Helm Treatment Half Face', 35000, 10500],
  ['Helm Treatment Full Face', 55000, 16500],
  ['Reglue Minor 30', 30000, 9000],
  ['Reglue Minor 50', 50000, 15000],
  ['Reglue Mayor 80', 80000, 24000],
  ['Dempul Minor 40', 40000, 12000],
  ['Dempul Minor 60', 60000, 18000],
  ['Dempul Minor 80', 80000, 24000],
  ['Tambahan 5', 5000, 1500],
  ['Tambahan 10', 10000, 3000],
  ['Tambahan 15', 15000, 4500],
].map(([nama_layanan, harga, fee_teknisi], i) => ({
  id_layanan: `LAY-${String(i + 1).padStart(3, '0')}`,
  nama_layanan,
  harga,
  fee_teknisi,
  aktif: true,
}));

// Nama & username awal; owner dapat mengubahnya nanti lewat halaman Pengguna.
const AKUN = [
  { id_pengguna: 'USR-01', nama: 'Owner', username: 'owner', peran: 'owner' },
  { id_pengguna: 'USR-02', nama: 'Staf 1', username: 'staf1', peran: 'staf' },
  { id_pengguna: 'USR-03', nama: 'Staf 2', username: 'staf2', peran: 'staf' },
];

async function main() {
  const env = loadDevVars();
  const passwords = process.argv.slice(2);

  console.log('1/3 Memeriksa sheet & header…');
  const { created, headersWritten } = await ensureSheets(env);
  console.log(`    sheet dibuat: ${created.join(', ') || '-'}`);
  console.log(`    header ditulis: ${headersWritten.join(', ') || '-'}`);

  console.log('2/3 Membaca Layanan & Pengguna…');
  const data = await batchGet(env, ['Layanan', 'Pengguna']);

  const adaLayanan = new Set(data.Layanan.map((r) => r.id_layanan));
  const layananBaru = LAYANAN.filter((l) => !adaLayanan.has(l.id_layanan));

  const adaId = new Set(data.Pengguna.map((r) => r.id_pengguna));
  const adaUsername = new Set(data.Pengguna.map((r) => String(r.username).toLowerCase()));
  const penggunaBaru = [];
  for (const [i, akun] of AKUN.entries()) {
    if (adaId.has(akun.id_pengguna)) continue;
    if (adaUsername.has(akun.username)) {
      throw new Error(`Username "${akun.username}" sudah dipakai pengguna lain; ${akun.id_pengguna} tidak dibuat.`);
    }
    const pw = passwords[i];
    if (!pw || pw.length < 8) {
      throw new Error(
        `Password ${akun.id_pengguna} (${akun.username}) wajib diisi, minimal 8 karakter.\n` +
          'Pakai: npm run seed -- <password_owner> <password_staf1> <password_staf2>',
      );
    }
    penggunaBaru.push({ ...akun, password_hash: await hashPassword(pw), no_hp: '', aktif: true });
  }

  console.log('3/3 Menulis data…');
  await batchWrite(env, { append: { Layanan: layananBaru, Pengguna: penggunaBaru } });
  console.log(`    layanan ditambah: ${layananBaru.length} (sudah ada ${adaLayanan.size})`);
  console.log(
    `    pengguna ditambah: ${penggunaBaru.map((p) => `${p.id_pengguna} ${p.username}`).join(', ') || '-'}`,
  );
  console.log('Selesai.');
}

main().catch((err) => {
  console.error(`Seed gagal: ${err.message}`);
  process.exit(1);
});
