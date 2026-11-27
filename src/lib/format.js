// Format tampilan (NFR-08). Data tetap disimpan sebagai angka & string ISO;
// fungsi di sini hanya untuk teks di layar. Zona waktu: Asia/Jakarta (BR-12).

const TZ = 'Asia/Jakarta';
const angka = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/** 25000 → "Rp25.000"; -5000 → "-Rp5.000" */
export function formatRupiah(n) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '-' : '') + 'Rp' + angka.format(Math.abs(v));
}

// 'YYYY-MM-DD' dibaca sebagai tengah malam WIB, bukan UTC, agar tanggal tidak bergeser.
function toDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00+07:00`);
  }
  return new Date(value);
}

function parts(value, withTime) {
  const d = toDate(value);
  if (Number.isNaN(d.getTime())) return null;
  const opts = { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' };
  if (withTime) Object.assign(opts, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const o = {};
  for (const p of new Intl.DateTimeFormat('id-ID', opts).formatToParts(d)) o[p.type] = p.value;
  return o;
}

/** '2026-11-19' atau '2026-11-19T14:30:00+07:00' → "19/11/2026" */
export function formatTanggal(value) {
  const p = parts(value, false);
  return p ? `${p.day}/${p.month}/${p.year}` : '';
}

/** '2026-11-19T14:30:00+07:00' → "19/11/2026 14.30" */
export function formatTanggalJam(value) {
  const p = parts(value, true);
  return p ? `${p.day}/${p.month}/${p.year} ${p.hour}.${p.minute}` : '';
}

/** Label jenis_antar untuk tampilan. */
export const LABEL_JENIS_ANTAR = {
  ambil_sendiri: 'Ambil sendiri',
  antar_gratis: 'Antar-jemput area gratis',
  antar_berbayar: 'Antar-jemput luar area',
};
