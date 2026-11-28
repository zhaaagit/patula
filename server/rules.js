// Aturan bisnis Patula.co (PRD §6, §10, Lampiran B). Semua fungsi murni: tanpa I/O.
// Semua hitungan uang dilakukan di sini dan selalu dihitung ulang di backend (CLAUDE.md aturan 1).
// Uang = integer rupiah; tanggal 'YYYY-MM-DD'; tanggal-jam ISO 8601 '+07:00' (NFR-08).

/** Teks bantuan batas Zona 1 (area gratis). Diisi setelah owner memutuskan (PRD §6.1, §14 no. 5). */
export const AREA_GRATIS_KETERANGAN = '';

export const JENIS_ANTAR = ['ambil_sendiri', 'antar_gratis', 'antar_berbayar'];
export const METODE_BAYAR = ['Cash', 'QRIS'];
export const STATUS = { PROSES: 'Proses', SELESAI: 'Selesai' };
/** BR-16: status pengerjaan per treatment (Detail_Order.status_kerja). Sel kosong = Belum. */
export const STATUS_KERJA = { BELUM: 'Belum', SUDAH: 'Sudah' };
export const statusKerja = (d) => (d?.status_kerja === STATUS_KERJA.SUDAH ? STATUS_KERJA.SUDAH : STATUS_KERJA.BELUM);

/** Error validasi aturan bisnis; router memetakannya ke 400 { error }. */
export class RuleError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RuleError';
  }
}

// ---------- Waktu (BR-12) ----------
// Runtime Workers memakai UTC. WIB = UTC+7 tanpa DST, jadi cukup geser 7 jam lalu baca komponen UTC.
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const pad = (n, w = 2) => String(n).padStart(w, '0');

function wibParts(date) {
  const d = new Date(new Date(date).getTime() + WIB_OFFSET_MS);
  if (Number.isNaN(d.getTime())) throw new RuleError('Tanggal tidak valid');
  return {
    y: d.getUTCFullYear(),
    m: pad(d.getUTCMonth() + 1),
    d: pad(d.getUTCDate()),
    hh: pad(d.getUTCHours()),
    mm: pad(d.getUTCMinutes()),
    ss: pad(d.getUTCSeconds()),
  };
}

/** Date → '2026-11-19T14:30:00+07:00' */
export function toIsoJakarta(date) {
  const p = wibParts(date);
  return `${p.y}-${p.m}-${p.d}T${p.hh}:${p.mm}:${p.ss}+07:00`;
}

/** Date → '2026-11-19' (tanggal WIB) */
export function dateJakarta(date) {
  const p = wibParts(date);
  return `${p.y}-${p.m}-${p.d}`;
}

/** Waktu sekarang sebagai ISO '+07:00'. Parameter `now` hanya untuk tes. */
export function nowJakarta(now = new Date()) {
  return toIsoJakarta(now);
}

/** Tanggal hari ini (WIB) 'YYYY-MM-DD'. */
export function todayJakarta(now = new Date()) {
  return dateJakarta(now);
}

/** Ambil bagian tanggal dari 'YYYY-MM-DD' atau ISO '+07:00'. */
function datePart(value) {
  return String(value ?? '').slice(0, 10);
}

export function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** '2026-11-30' + 1 → '2026-12-01' */
export function addDays(tanggal, n) {
  const d = new Date(`${tanggal}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Tanggal (atau tanggal-jam) berada di rentang [from, to] inklusif. */
export function inRange(value, from, to) {
  const t = datePart(value);
  if (!t) return false;
  return (!from || t >= from) && (!to || t <= to);
}

/** Rentang bulan berjalan (WIB): { from: 'YYYY-MM-01', to: 'YYYY-MM-<akhir>' } */
export function monthRangeJakarta(now = new Date()) {
  const today = todayJakarta(now);
  const from = today.slice(0, 8) + '01';
  const nextMonth = new Date(`${from}T00:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  return { from, to: addDays(nextMonth.toISOString().slice(0, 10), -1) };
}

// ---------- No. HP ----------
/** 0812…, +62812…, 62812…, 812… → '62812…'; null jika tidak valid. */
export function normalizePhone(input) {
  if (input === null || input === undefined) return null;
  let s = String(input).replace(/[\s\-().]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('0')) s = '62' + s.slice(1);
  else if (s.startsWith('8')) s = '62' + s;
  return /^628\d{7,11}$/.test(s) ? s : null;
}

// ---------- Uang ----------
function isRupiah(n) {
  return Number.isInteger(n) && n >= 0;
}

/** BR-05: 30% harga, dibulatkan ke ratusan terdekat. Hitungan integer agar bebas galat float. */
export function feeDefault(harga) {
  const h = Number(harga);
  if (!isRupiah(h)) throw new RuleError('Harga harus bilangan bulat ≥ 0');
  return Math.round((h * 3) / 1000) * 100;
}

/** 25000 → 'Rp25.000' (untuk teks nota; tidak bergantung data locale runtime). */
export function rupiah(n) {
  const v = Math.round(Number(n) || 0);
  const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-' : '') + 'Rp' + s;
}

// ---------- Antar-jemput (BR-07, BR-13, BR-14, tabel §6.1) ----------
/** → pesan error (string) atau null jika valid. */
export function validateDelivery({ jenis_antar, ongkir, id_pengantar } = {}) {
  if (!JENIS_ANTAR.includes(jenis_antar)) {
    return 'Jenis antar harus ambil_sendiri, antar_gratis, atau antar_berbayar';
  }
  const o = ongkir === undefined || ongkir === null || ongkir === '' ? 0 : Number(ongkir);
  if (!isRupiah(o)) return 'Ongkir harus bilangan bulat ≥ 0';
  const adaPengantar = typeof id_pengantar === 'string' && id_pengantar.trim() !== '';

  if (jenis_antar === 'antar_berbayar') {
    if (o <= 0) return 'Ongkir wajib diisi lebih dari 0 untuk antar-jemput luar area';
  } else if (o !== 0) {
    return 'Ongkir hanya boleh diisi untuk antar-jemput luar area';
  }
  if (jenis_antar === 'ambil_sendiri') {
    if (adaPengantar) return 'Pengantar harus kosong untuk ambil sendiri';
  } else if (!adaPengantar) {
    return 'Pengantar wajib diisi untuk antar-jemput';
  }
  return null;
}

// ---------- Order ----------
function getLayanan(layananMap, id) {
  if (layananMap instanceof Map) return layananMap.get(id);
  return layananMap?.[id];
}

/** Array baris Layanan → Map id_layanan → layanan. */
export function toLayananMap(rows) {
  return new Map((rows || []).map((l) => [l.id_layanan, l]));
}

/**
 * Hitung order dari data Layanan di sheet (BR-04: harga & fee disalin, bukan dari browser).
 * items: [{ id_layanan, jenis_barang, id_teknisi, barang_ke? }]
 *   `barang_ke` (bilangan bulat ≥ 1, opsional) mengelompokkan beberapa treatment ke satu barang (BR-15).
 *   Item tanpa `barang_ke` dianggap barang tersendiri.
 * → { items: [{ id_layanan, jenis_barang, id_teknisi, harga, fee_teknisi, barang_ke }], subtotal, jenis_antar, ongkir, id_pengantar, total }
 *   `barang_ke` pada hasil dinomori ulang 1..N menurut urutan kemunculan.
 * Melempar RuleError jika tidak valid.
 */
export function calcOrder(items, layananMap, delivery = {}) {
  if (!Array.isArray(items) || items.length === 0) throw new RuleError('Order minimal berisi 1 item');
  const err = validateDelivery(delivery);
  if (err) throw new RuleError(err);

  const nomorBarang = new Map(); // kunci barang_ke dari klien → nomor barang 1..N
  const jenisBarang = new Map(); // nomor barang → jenis_barang (harus sama dalam satu barang)
  const hasil = items.map((it, i) => {
    const l = getLayanan(layananMap, it?.id_layanan);
    if (!l) throw new RuleError(`Item ${i + 1}: layanan tidak ditemukan`);
    if (l.aktif === false) throw new RuleError(`Item ${i + 1}: layanan ${l.nama_layanan} sudah tidak aktif`);
    const harga = Number(l.harga);
    const fee = Number(l.fee_teknisi);
    if (!isRupiah(harga) || !isRupiah(fee)) throw new RuleError(`Item ${i + 1}: data harga layanan tidak valid`);
    const teknisi = typeof it.id_teknisi === 'string' && it.id_teknisi.trim() !== '' ? it.id_teknisi.trim() : null;
    const ke = it.barang_ke;
    if (ke !== undefined && ke !== null && !(Number.isInteger(ke) && ke >= 1)) {
      throw new RuleError(`Item ${i + 1}: barang_ke harus bilangan bulat ≥ 1`);
    }
    const kunci = ke === undefined || ke === null ? `#${i}` : ke;
    if (!nomorBarang.has(kunci)) nomorBarang.set(kunci, nomorBarang.size + 1);
    const barang_ke = nomorBarang.get(kunci);
    const jenis_barang = String(it.jenis_barang ?? '').trim();
    if (jenisBarang.has(barang_ke) && jenisBarang.get(barang_ke) !== jenis_barang) {
      throw new RuleError(`Item ${i + 1}: jenis barang harus sama dengan treatment lain pada barang yang sama`);
    }
    jenisBarang.set(barang_ke, jenis_barang);
    return { id_layanan: l.id_layanan, jenis_barang, id_teknisi: teknisi, harga, fee_teknisi: fee, barang_ke };
  });

  const subtotal = hasil.reduce((s, it) => s + it.harga, 0);
  const ongkir = delivery.jenis_antar === 'antar_berbayar' ? Number(delivery.ongkir) : 0;
  const id_pengantar = delivery.jenis_antar === 'ambil_sendiri' ? null : delivery.id_pengantar.trim();
  return { items: hasil, subtotal, jenis_antar: delivery.jenis_antar, ongkir, id_pengantar, total: subtotal + ongkir };
}

/**
 * F-08 + BR-16: order siap diselesaikan owner jika semua treatment punya teknisi dan sudah dikerjakan.
 * Melempar RuleError dengan pesan untuk pengguna.
 */
export function assertSiapSelesai(details) {
  const items = details || [];
  if (items.length === 0) throw new RuleError('Order tidak punya item');
  if (items.some((d) => !d.id_teknisi)) throw new RuleError('Semua item harus punya teknisi sebelum Selesai');
  const belum = items.filter((d) => statusKerja(d) !== STATUS_KERJA.SUDAH).length;
  if (belum) throw new RuleError(`Masih ada ${belum} treatment yang belum ditandai sudah dikerjakan`);
}

/**
 * BR-08: baris Fee_Staf saat order Selesai.
 * Satu baris `fee` per teknisi (jumlah fee item yang ia kerjakan, urut kemunculan),
 * lalu satu baris `ongkir` untuk pengantar jika ongkir > 0.
 */
export function buildFeeRows(order, details) {
  if (!order?.tanggal_selesai) throw new RuleError('tanggal_selesai belum diisi');
  const items = (details || []).filter((d) => d.id_order === order.id_order);
  if (items.length === 0) throw new RuleError('Order tidak punya item');
  if (items.some((d) => !d.id_teknisi)) throw new RuleError('Semua item harus punya teknisi sebelum Selesai');

  const perTeknisi = new Map();
  for (const d of items) perTeknisi.set(d.id_teknisi, (perTeknisi.get(d.id_teknisi) || 0) + Number(d.fee_teknisi));
  const rows = [...perTeknisi].map(([id_pengguna, nominal]) => ({ id_pengguna, jenis: 'fee', nominal }));
  const ongkir = Number(order.ongkir) || 0;
  if (ongkir > 0) {
    if (!order.id_pengantar) throw new RuleError('Pengantar belum diisi');
    rows.push({ id_pengguna: order.id_pengantar, jenis: 'ongkir', nominal: ongkir });
  }
  const tanggal = datePart(order.tanggal_selesai);
  return rows.map((r, i) => ({
    id_fee: feeId(order.id_order, i + 1),
    id_order: order.id_order,
    id_pengguna: r.id_pengguna,
    jenis: r.jenis,
    nominal: r.nominal,
    tanggal,
  }));
}

// ---------- ID (PRD §10 Format ID) ----------
const ID_FORMAT = {
  PTL: { width: 3, daily: true },
  EXP: { width: 3, daily: true },
  PLG: { width: 4 },
  LAY: { width: 3 },
  USR: { width: 2 },
};

/** '2026-11-19' → '261119' */
export function yymmdd(tanggal) {
  if (!isValidDate(tanggal)) throw new RuleError('Tanggal tidak valid');
  return tanggal.slice(2, 4) + tanggal.slice(5, 7) + tanggal.slice(8, 10);
}

/**
 * ID berikutnya: PTL-YYMMDD-NNN, EXP-YYMMDD-NNN (urut per hari), PLG-NNNN, LAY-NNN, USR-NN.
 * Nomor = nomor terbesar yang sudah ada + 1 (sama dengan "jumlah baris + 1" selama tidak ada
 * baris terhapus, tetapi tidak bisa bentrok). Sufiks '-B' (id dobel) diabaikan saat menghitung.
 */
export function nextId(prefix, existingIds, tanggal) {
  const fmt = ID_FORMAT[prefix];
  if (!fmt) throw new RuleError(`Prefix ID tidak dikenal: ${prefix}`);
  const head = fmt.daily ? `${prefix}-${yymmdd(tanggal)}-` : `${prefix}-`;
  const re = new RegExp(`^${head}(\\d+)(?:-B)?$`);
  let max = 0;
  for (const id of existingIds || []) {
    const m = re.exec(String(id));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return head + pad(max + 1, fmt.width);
}

/** Detail_Order: '{id_order}-NN' (urutan mulai 1). */
export function detailId(id_order, urutan) {
  return `${id_order}-${pad(urutan)}`;
}

/** Detail_Order.id_barang: '{id_order}-B{N}' (N = nomor barang dalam order, mulai 1). BR-15. */
export function barangId(id_order, urutan) {
  return `${id_order}-B${urutan}`;
}

/** Fee_Staf: 'FEE-{id_order}-NN' (urutan mulai 1). */
export function feeId(id_order, urutan) {
  return `FEE-${id_order}-${pad(urutan)}`;
}

// ---------- Nota WhatsApp (Lampiran B) ----------
/** Teks nota persis Lampiran B. details = baris Detail_Order milik order (urut id_detail). */
export function buildNotaText(order, details, pelanggan, layananMap) {
  const items = (details || [])
    .filter((d) => !d.id_order || d.id_order === order.id_order)
    .slice()
    .sort((a, b) => String(a.id_detail).localeCompare(String(b.id_detail)));
  const [y, m, d] = datePart(order.tanggal_masuk).split('-');

  const lines = [
    '*NOTA PATULA.CO*',
    `No. Nota : ${order.id_order}`,
    `Tanggal  : ${d}/${m}/${y}`,
    `Pelanggan: ${pelanggan?.nama || '-'}`,
    '',
    'Rincian:',
  ];
  items.forEach((it, i) => {
    const nama = getLayanan(layananMap, it.id_layanan)?.nama_layanan || it.id_layanan;
    const barang = String(it.jenis_barang ?? '').trim();
    lines.push(`${i + 1}. ${nama}${barang ? ` – ${barang}` : ''}`, `   ${rupiah(it.harga)}`);
  });
  lines.push('', `Subtotal : ${rupiah(order.subtotal)}`);
  if (order.jenis_antar === 'antar_gratis') {
    lines.push('Antar-jemput: Area UNNES', 'Ongkir   : GRATIS');
  } else if (order.jenis_antar === 'antar_berbayar') {
    lines.push('Antar-jemput: Luar area', `Ongkir   : ${rupiah(order.ongkir)}`);
  }
  lines.push(
    `*TOTAL   : ${rupiah(order.total)}*`,
    `Bayar    : ${order.metode_bayar}`,
    '',
    `Status: ${order.status === STATUS.SELESAI ? 'Selesai' : 'Sedang diproses'}`,
    'Terima kasih telah mempercayakan barang Anda ke Patula.co 🙏'
  );
  return lines.join('\n');
}

/** https://wa.me/{628…}?text={teks ter-encode} */
export function buildWaUrl(no_hp, text) {
  const hp = normalizePhone(no_hp) ?? '';
  return `https://wa.me/${hp}?text=${encodeURIComponent(text)}`;
}

// ---------- Laporan (F-11, BR-09, BR-10) ----------
/**
 * data: { Order, Detail_Order, Fee_Staf, Pengeluaran, Layanan, Pengguna } (array baris sheet).
 * Bentuk hasil = GET /api/reports di API.md.
 * - Pendapatan, order Selesai, layanan terlaris: order Selesai dengan tanggal_selesai di periode (BR-09).
 * - Fee & ongkir: baris Fee_Staf dengan tanggal di periode (tanggal = tanggal_selesai order).
 * - laba_bersih = pendapatan − total_fee − total_pengeluaran; ongkir bukan pendapatan (BR-10).
 * - jenis_antar: order dengan tanggal_masuk di periode. order_proses: semua order Proses saat ini.
 */
export function calcSummary(data, from, to) {
  const orders = data.Order || [];
  const details = data.Detail_Order || [];
  const fees = (data.Fee_Staf || []).filter((f) => inRange(f.tanggal, from, to));
  const exps = (data.Pengeluaran || []).filter((e) => inRange(e.tanggal, from, to));
  const layanan = toLayananMap(data.Layanan);
  const namaUser = new Map((data.Pengguna || []).map((u) => [u.id_pengguna, u.nama]));
  const num = (v) => Number(v) || 0;
  const sum = (arr, k) => arr.reduce((s, x) => s + num(x[k]), 0);

  const selesai = orders.filter((o) => o.status === STATUS.SELESAI && inRange(o.tanggal_selesai, from, to));
  const idSelesai = new Set(selesai.map((o) => o.id_order));

  const pendapatan = sum(selesai, 'subtotal');
  const total_fee = sum(fees.filter((f) => f.jenis === 'fee'), 'nominal');
  const total_ongkir = sum(fees.filter((f) => f.jenis === 'ongkir'), 'nominal');
  const total_pengeluaran = sum(exps, 'nominal');

  const perHari = new Map();
  for (const o of selesai) {
    const t = datePart(o.tanggal_selesai);
    perHari.set(t, (perHari.get(t) || 0) + num(o.subtotal));
  }
  const pendapatan_harian = [];
  for (let t = from; t <= to; t = addDays(t, 1)) pendapatan_harian.push({ tanggal: t, pendapatan: perHari.get(t) || 0 });

  const perKat = new Map();
  for (const e of exps) perKat.set(e.kategori, (perKat.get(e.kategori) || 0) + num(e.nominal));

  const perStaf = new Map();
  for (const f of fees) {
    if (f.jenis !== 'fee' && f.jenis !== 'ongkir') continue;
    const r = perStaf.get(f.id_pengguna) || { id_pengguna: f.id_pengguna, nama: namaUser.get(f.id_pengguna) ?? null, fee: 0, ongkir: 0 };
    r[f.jenis] += num(f.nominal);
    perStaf.set(f.id_pengguna, r);
  }

  const perLay = new Map();
  for (const d of details) {
    if (!idSelesai.has(d.id_order)) continue;
    const r = perLay.get(d.id_layanan) || {
      id_layanan: d.id_layanan,
      nama_layanan: layanan.get(d.id_layanan)?.nama_layanan ?? d.id_layanan,
      jumlah: 0,
      pendapatan: 0,
    };
    r.jumlah += 1;
    r.pendapatan += num(d.harga);
    perLay.set(d.id_layanan, r);
  }

  const jenis_antar = { ambil_sendiri: 0, antar_gratis: 0, antar_berbayar: 0 };
  for (const o of orders) {
    if (inRange(o.tanggal_masuk, from, to) && o.jenis_antar in jenis_antar) jenis_antar[o.jenis_antar] += 1;
  }

  return {
    from,
    to,
    ringkasan: {
      order_selesai: selesai.length,
      pendapatan,
      total_ongkir,
      total_fee,
      total_pengeluaran,
      laba_bersih: pendapatan - total_fee - total_pengeluaran,
      order_proses: orders.filter((o) => o.status === STATUS.PROSES).length,
    },
    pendapatan_harian,
    pengeluaran_kategori: [...perKat]
      .map(([kategori, nominal]) => ({ kategori, nominal }))
      .sort((a, b) => b.nominal - a.nominal),
    rekap_staf: [...perStaf.values()].sort((a, b) => b.fee + b.ongkir - (a.fee + a.ongkir)),
    layanan_terlaris: [...perLay.values()]
      .sort((a, b) => b.jumlah - a.jumlah || b.pendapatan - a.pendapatan)
      .slice(0, 5),
    jenis_antar,
  };
}

// ---------- Pengeluaran (F-09) ----------
export const KATEGORI_PENGELUARAN = ['Bahan & sabun', 'Peralatan', 'Listrik & air', 'Sewa', 'Gaji', 'Transport', 'Lain-lain'];

// ---------- Ekspor laporan (F-12) ----------
/**
 * Data untuk file Excel (dibuat di browser, aturan 11 CLAUDE.md). Tiap sheet = array objek,
 * kunci = judul kolom Indonesia, uang = angka murni. Bentuk hasil = GET /api/reports/export di API.md.
 * data: { Order, Detail_Order, Fee_Staf, Pengeluaran, Layanan, Pengguna, Pelanggan }.
 */
export function buildExportSheets(data, from, to) {
  const s = calcSummary(data, from, to);
  const r = s.ringkasan;
  const namaUser = new Map((data.Pengguna || []).map((u) => [u.id_pengguna, u.nama]));
  const namaPlg = new Map((data.Pelanggan || []).map((p) => [p.id_pelanggan, p.nama]));
  const jumlahItem = new Map();
  for (const d of data.Detail_Order || []) jumlahItem.set(d.id_order, (jumlahItem.get(d.id_order) || 0) + 1);
  const byDate = (key) => (a, b) => String(a[key]).localeCompare(String(b[key]));

  return {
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
    Order: (data.Order || [])
      .filter((o) => o.status === STATUS.SELESAI && inRange(o.tanggal_selesai, from, to))
      .sort(byDate('tanggal_selesai'))
      .map((o) => ({
        'No. Nota': o.id_order,
        'Tanggal Masuk': o.tanggal_masuk,
        'Tanggal Selesai': o.tanggal_selesai,
        Pelanggan: namaPlg.get(o.id_pelanggan) ?? '',
        'Jumlah Item': jumlahItem.get(o.id_order) || 0,
        'Jenis Antar': o.jenis_antar,
        Subtotal: Number(o.subtotal) || 0,
        Ongkir: Number(o.ongkir) || 0,
        Total: Number(o.total) || 0,
        'Metode Bayar': o.metode_bayar,
        Pengantar: namaUser.get(o.id_pengantar) ?? '',
      })),
    Pengeluaran: (data.Pengeluaran || [])
      .filter((e) => inRange(e.tanggal, from, to))
      .sort(byDate('tanggal'))
      .map((e) => ({
        'ID Pengeluaran': e.id_pengeluaran,
        Tanggal: e.tanggal,
        Kategori: e.kategori,
        Nominal: Number(e.nominal) || 0,
        Keterangan: e.keterangan ?? '',
        Pencatat: namaUser.get(e.id_pencatat) ?? '',
      })),
    Fee: (data.Fee_Staf || [])
      .filter((f) => inRange(f.tanggal, from, to))
      .sort(byDate('tanggal'))
      .map((f) => ({
        'ID Fee': f.id_fee,
        'No. Nota': f.id_order,
        Nama: namaUser.get(f.id_pengguna) ?? '',
        Jenis: f.jenis,
        Nominal: Number(f.nominal) || 0,
        Tanggal: f.tanggal,
      })),
  };
}
