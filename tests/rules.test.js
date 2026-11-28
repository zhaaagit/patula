import { describe, it, expect } from 'vitest';
import {
  AREA_GRATIS_KETERANGAN,
  RuleError,
  nowJakarta,
  todayJakarta,
  toIsoJakarta,
  monthRangeJakarta,
  addDays,
  normalizePhone,
  feeDefault,
  rupiah,
  validateDelivery,
  calcOrder,
  barangId,
  buildFeeRows,
  assertSiapSelesai,
  statusKerja,
  calcSummary,
  nextId,
  detailId,
  buildNotaText,
  buildWaUrl,
  toLayananMap,
} from '../server/rules.js';

// Potongan Lampiran A
const LAYANAN = [
  { id_layanan: 'LAY-001', nama_layanan: 'Fast Clean', harga: 20000, fee_teknisi: 6000, aktif: true },
  { id_layanan: 'LAY-002', nama_layanan: 'Fast Clean White', harga: 25000, fee_teknisi: 7500, aktif: true },
  { id_layanan: 'LAY-012', nama_layanan: 'Unyellowing', harga: 40000, fee_teknisi: 12000, aktif: true },
  { id_layanan: 'LAY-099', nama_layanan: 'Layanan Lama', harga: 10000, fee_teknisi: 3000, aktif: false },
];
const MAP = toLayananMap(LAYANAN);

// Contoh POST /api/orders PRD §11
const CONTOH_ITEMS = [
  { id_layanan: 'LAY-002', jenis_barang: 'Sneakers putih', id_teknisi: 'USR-02' },
  { id_layanan: 'LAY-012', jenis_barang: 'Sneakers putih (sol)', id_teknisi: null },
];
const CONTOH_ANTAR = { jenis_antar: 'antar_berbayar', ongkir: 10000, id_pengantar: 'USR-03' };

describe('waktu Asia/Jakarta', () => {
  it('format ISO +07:00', () => {
    expect(toIsoJakarta(new Date('2026-11-19T07:30:05Z'))).toBe('2026-11-19T14:30:05+07:00');
    expect(nowJakarta(new Date('2026-11-19T07:30:05Z'))).toBe('2026-11-19T14:30:05+07:00');
  });
  it('tepat di pergantian hari WIB', () => {
    // 16:59:59 UTC = 23:59:59 WIB; 17:00:00 UTC = 00:00:00 WIB hari berikutnya
    expect(todayJakarta(new Date('2026-11-18T16:59:59Z'))).toBe('2026-11-18');
    expect(todayJakarta(new Date('2026-11-18T17:00:00Z'))).toBe('2026-11-19');
    expect(nowJakarta(new Date('2026-11-18T17:00:00Z'))).toBe('2026-11-19T00:00:00+07:00');
  });
  it('pergantian tahun & bulan', () => {
    expect(todayJakarta(new Date('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(monthRangeJakarta(new Date('2026-02-10T00:00:00Z'))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    // 31 Okt 20:00 UTC = 1 Nov WIB
    expect(monthRangeJakarta(new Date('2026-10-31T20:00:00Z'))).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
});

describe('normalizePhone', () => {
  it('4 format menjadi 628…', () => {
    for (const input of ['081234567890', '+6281234567890', '6281234567890', '81234567890']) {
      expect(normalizePhone(input)).toBe('6281234567890');
    }
  });
  it('spasi & tanda hubung dibuang', () => {
    expect(normalizePhone('0812-3456 7890')).toBe('6281234567890');
  });
  it('tidak valid → null', () => {
    for (const input of ['', null, undefined, '12345', '021555123', 'abc', '0812']) {
      expect(normalizePhone(input)).toBeNull();
    }
  });
});

describe('feeDefault & rupiah', () => {
  it('30% dibulatkan ke ratusan terdekat', () => {
    expect(feeDefault(25000)).toBe(7500);
    expect(feeDefault(40000)).toBe(12000);
    expect(feeDefault(5000)).toBe(1500);
    expect(feeDefault(12345)).toBe(3700); // 3703,5
    expect(feeDefault(12500)).toBe(3800); // 3750 → 3800
  });
  it('cocok dengan seluruh pola Lampiran A (fee = 30% harga)', () => {
    for (const h of [20000, 35000, 45000, 55000, 150000, 250000]) expect(feeDefault(h)).toBe(h * 0.3);
  });
  it('harga tidak valid ditolak', () => {
    expect(() => feeDefault(-1)).toThrow(RuleError);
    expect(() => feeDefault(1.5)).toThrow(RuleError);
  });
  it('rupiah', () => {
    expect(rupiah(25000)).toBe('Rp25.000');
    expect(rupiah(1250000)).toBe('Rp1.250.000');
    expect(rupiah(0)).toBe('Rp0');
  });
});

describe('validateDelivery (tabel §6.1)', () => {
  it('kombinasi valid', () => {
    expect(validateDelivery({ jenis_antar: 'ambil_sendiri', ongkir: 0, id_pengantar: null })).toBeNull();
    expect(validateDelivery({ jenis_antar: 'ambil_sendiri' })).toBeNull();
    expect(validateDelivery({ jenis_antar: 'antar_gratis', ongkir: 0, id_pengantar: 'USR-02' })).toBeNull();
    expect(validateDelivery(CONTOH_ANTAR)).toBeNull();
  });
  it('ongkir > 0 pada antar_gratis ditolak', () => {
    expect(validateDelivery({ jenis_antar: 'antar_gratis', ongkir: 5000, id_pengantar: 'USR-02' })).toMatch(/Ongkir/);
  });
  it('ongkir > 0 pada ambil_sendiri ditolak', () => {
    expect(validateDelivery({ jenis_antar: 'ambil_sendiri', ongkir: 5000 })).toMatch(/Ongkir/);
  });
  it('ambil_sendiri dengan pengantar ditolak', () => {
    expect(validateDelivery({ jenis_antar: 'ambil_sendiri', ongkir: 0, id_pengantar: 'USR-02' })).toMatch(/Pengantar/);
  });
  it('antar tanpa pengantar ditolak', () => {
    expect(validateDelivery({ jenis_antar: 'antar_gratis', ongkir: 0, id_pengantar: '' })).toMatch(/Pengantar/);
    expect(validateDelivery({ jenis_antar: 'antar_berbayar', ongkir: 10000 })).toMatch(/Pengantar/);
  });
  it('antar_berbayar wajib ongkir > 0', () => {
    expect(validateDelivery({ jenis_antar: 'antar_berbayar', ongkir: 0, id_pengantar: 'USR-03' })).toMatch(/Ongkir/);
  });
  it('jenis atau ongkir tidak valid ditolak', () => {
    expect(validateDelivery({ jenis_antar: 'kurir' })).toMatch(/Jenis antar/);
    expect(validateDelivery({ jenis_antar: 'antar_berbayar', ongkir: -100, id_pengantar: 'USR-03' })).toMatch(/Ongkir/);
    expect(validateDelivery({ jenis_antar: 'antar_berbayar', ongkir: 'abc', id_pengantar: 'USR-03' })).toMatch(/Ongkir/);
  });
});

describe('calcOrder', () => {
  it('contoh PRD §11: subtotal 65000, total 75000', () => {
    const r = calcOrder(CONTOH_ITEMS, MAP, CONTOH_ANTAR);
    expect(r.subtotal).toBe(65000);
    expect(r.ongkir).toBe(10000);
    expect(r.total).toBe(75000);
    expect(r.id_pengantar).toBe('USR-03');
    expect(r.items.map((i) => [i.harga, i.fee_teknisi, i.id_teknisi])).toEqual([
      [25000, 7500, 'USR-02'],
      [40000, 12000, null],
    ]);
  });
  it('harga dari browser diabaikan (BR-04)', () => {
    const r = calcOrder([{ id_layanan: 'LAY-002', harga: 1, fee_teknisi: 999999 }], MAP, { jenis_antar: 'ambil_sendiri' });
    expect(r.items[0]).toMatchObject({ harga: 25000, fee_teknisi: 7500 });
    expect(r.total).toBe(25000);
  });
  it('menolak item kosong, layanan tak dikenal, layanan nonaktif, antar tidak valid', () => {
    expect(() => calcOrder([], MAP, { jenis_antar: 'ambil_sendiri' })).toThrow(/minimal/);
    expect(() => calcOrder([{ id_layanan: 'LAY-777' }], MAP, { jenis_antar: 'ambil_sendiri' })).toThrow(/tidak ditemukan/);
    expect(() => calcOrder([{ id_layanan: 'LAY-099' }], MAP, { jenis_antar: 'ambil_sendiri' })).toThrow(/tidak aktif/);
    expect(() => calcOrder(CONTOH_ITEMS, MAP, { jenis_antar: 'antar_gratis', ongkir: 5000, id_pengantar: 'USR-02' })).toThrow(RuleError);
  });
  it('BR-15: barang_ke mengelompokkan treatment, dinomori ulang 1..N menurut kemunculan', () => {
    const r = calcOrder(
      [
        { id_layanan: 'LAY-001', jenis_barang: 'Sneakers putih', id_teknisi: 'USR-02', barang_ke: 5 },
        { id_layanan: 'LAY-002', jenis_barang: 'Sepatu hitam', barang_ke: 9 },
        { id_layanan: 'LAY-002', jenis_barang: 'Sneakers putih', id_teknisi: 'USR-03', barang_ke: 5 },
        { id_layanan: 'LAY-001', jenis_barang: 'Topi' }, // tanpa barang_ke = barang tersendiri
      ],
      MAP,
      { jenis_antar: 'ambil_sendiri' },
    );
    expect(r.items.map((i) => i.barang_ke)).toEqual([1, 2, 1, 3]);
  });
  it('BR-15: jenis_barang berbeda dalam satu barang ditolak; barang_ke tidak valid ditolak', () => {
    const antar = { jenis_antar: 'ambil_sendiri' };
    expect(() =>
      calcOrder([{ id_layanan: 'LAY-001', jenis_barang: 'A', barang_ke: 1 }, { id_layanan: 'LAY-001', jenis_barang: 'B', barang_ke: 1 }], MAP, antar),
    ).toThrow(/jenis barang harus sama/);
    for (const ke of [0, -1, 1.5, '1']) {
      expect(() => calcOrder([{ id_layanan: 'LAY-001', barang_ke: ke }], MAP, antar)).toThrow(/barang_ke/);
    }
  });
  it('barangId: {id_order}-B{N}', () => {
    expect(barangId('PTL-261119-003', 2)).toBe('PTL-261119-003-B2');
  });
  it('menerima layananMap berupa objek biasa', () => {
    const obj = Object.fromEntries(LAYANAN.map((l) => [l.id_layanan, l]));
    expect(calcOrder(CONTOH_ITEMS, obj, CONTOH_ANTAR).total).toBe(75000);
  });
});

describe('buildFeeRows (BR-08)', () => {
  const order = {
    id_order: 'PTL-261119-003', ongkir: 10000, id_pengantar: 'USR-03',
    tanggal_selesai: '2026-11-21T10:00:00+07:00',
  };
  const details = [
    { id_detail: 'PTL-261119-003-01', id_order: 'PTL-261119-003', id_teknisi: 'USR-02', fee_teknisi: 7500 },
    { id_detail: 'PTL-261119-003-02', id_order: 'PTL-261119-003', id_teknisi: 'USR-03', fee_teknisi: 12000 },
    { id_detail: 'PTL-261119-003-03', id_order: 'PTL-261119-003', id_teknisi: 'USR-02', fee_teknisi: 6000 },
    { id_detail: 'PTL-261119-004-01', id_order: 'PTL-261119-004', id_teknisi: 'USR-02', fee_teknisi: 9000 },
  ];

  it('satu nota 2 teknisi → 2 baris fee + 1 baris ongkir', () => {
    expect(buildFeeRows(order, details)).toEqual([
      { id_fee: 'FEE-PTL-261119-003-01', id_order: 'PTL-261119-003', id_pengguna: 'USR-02', jenis: 'fee', nominal: 13500, tanggal: '2026-11-21' },
      { id_fee: 'FEE-PTL-261119-003-02', id_order: 'PTL-261119-003', id_pengguna: 'USR-03', jenis: 'fee', nominal: 12000, tanggal: '2026-11-21' },
      { id_fee: 'FEE-PTL-261119-003-03', id_order: 'PTL-261119-003', id_pengguna: 'USR-03', jenis: 'ongkir', nominal: 10000, tanggal: '2026-11-21' },
    ]);
  });
  it('ongkir 0 → tanpa baris ongkir', () => {
    const rows = buildFeeRows({ ...order, ongkir: 0, id_pengantar: 'USR-03' }, details);
    expect(rows.map((r) => r.jenis)).toEqual(['fee', 'fee']);
  });
  it('item tanpa teknisi ditolak', () => {
    const d = details.map((x, i) => (i === 1 ? { ...x, id_teknisi: '' } : x));
    expect(() => buildFeeRows(order, d)).toThrow(/teknisi/);
  });
});

describe('assertSiapSelesai & statusKerja (F-08, BR-16)', () => {
  const d = (id_teknisi, status_kerja) => ({ id_teknisi, status_kerja });
  it('semua punya teknisi dan Sudah → lolos', () => {
    expect(() => assertSiapSelesai([d('USR-02', 'Sudah'), d('USR-03', 'Sudah')])).not.toThrow();
  });
  it('teknisi kosong, treatment Belum/kosong, atau tanpa item → RuleError', () => {
    expect(() => assertSiapSelesai([d('', 'Sudah')])).toThrow(/teknisi/);
    expect(() => assertSiapSelesai([d('USR-02', 'Sudah'), d('USR-03', 'Belum'), d('USR-03', '')])).toThrow(
      'Masih ada 2 treatment yang belum ditandai sudah dikerjakan',
    );
    expect(() => assertSiapSelesai([])).toThrow(RuleError);
  });
  it('statusKerja: hanya "Sudah" yang dianggap Sudah', () => {
    expect([statusKerja(d('x', 'Sudah')), statusKerja(d('x', '')), statusKerja({}), statusKerja(d('x', 'sudah'))]).toEqual([
      'Sudah', 'Belum', 'Belum', 'Belum',
    ]);
  });
});

describe('nextId', () => {
  it('PTL urut per hari', () => {
    const ids = ['PTL-261119-001', 'PTL-261119-002', 'PTL-261118-007'];
    expect(nextId('PTL', ids, '2026-11-19')).toBe('PTL-261119-003');
    expect(nextId('PTL', ids, '2026-11-20')).toBe('PTL-261120-001');
    expect(nextId('PTL', [...ids, 'PTL-261119-003-B'], '2026-11-19')).toBe('PTL-261119-004');
  });
  it('EXP, PLG, LAY, USR', () => {
    expect(nextId('EXP', [], '2026-11-19')).toBe('EXP-261119-001');
    expect(nextId('PLG', ['PLG-0041', 'PLG-0009'])).toBe('PLG-0042');
    expect(nextId('LAY', ['LAY-042'])).toBe('LAY-043');
    expect(nextId('USR', ['USR-01', 'USR-02'])).toBe('USR-03');
  });
  it('detailId & prefix tidak dikenal', () => {
    expect(detailId('PTL-261119-003', 2)).toBe('PTL-261119-003-02');
    expect(() => nextId('XYZ', [])).toThrow(RuleError);
  });
});

describe('nota WhatsApp (Lampiran B)', () => {
  const order = {
    id_order: 'PTL-261119-003', tanggal_masuk: '2026-11-19', subtotal: 65000,
    jenis_antar: 'antar_berbayar', ongkir: 10000, total: 75000, metode_bayar: 'QRIS', status: 'Proses',
  };
  const details = [
    { id_detail: 'PTL-261119-003-02', id_order: 'PTL-261119-003', id_layanan: 'LAY-012', jenis_barang: 'Sneakers putih (sol)', harga: 40000 },
    { id_detail: 'PTL-261119-003-01', id_order: 'PTL-261119-003', id_layanan: 'LAY-002', jenis_barang: 'Sneakers putih', harga: 25000 },
  ];
  const pelanggan = { id_pelanggan: 'PLG-0042', nama: 'Budi', no_hp: '6281234567890' };

  const LAMPIRAN_B = `*NOTA PATULA.CO*
No. Nota : PTL-261119-003
Tanggal  : 19/11/2026
Pelanggan: Budi

Rincian:
1. Fast Clean White – Sneakers putih
   Rp25.000
2. Unyellowing – Sneakers putih (sol)
   Rp40.000

Subtotal : Rp65.000
Antar-jemput: Luar area
Ongkir   : Rp10.000
*TOTAL   : Rp75.000*
Bayar    : QRIS

Status: Sedang diproses
Terima kasih telah mempercayakan barang Anda ke Patula.co 🙏`;

  it('sama persis dengan Lampiran B', () => {
    expect(buildNotaText(order, details, pelanggan, MAP)).toBe(LAMPIRAN_B);
  });
  it('antar_gratis: Area UNNES & GRATIS', () => {
    const t = buildNotaText({ ...order, jenis_antar: 'antar_gratis', ongkir: 0, total: 65000 }, details, pelanggan, MAP);
    expect(t).toContain('Subtotal : Rp65.000\nAntar-jemput: Area UNNES\nOngkir   : GRATIS\n*TOTAL   : Rp65.000*');
  });
  it('ambil_sendiri: baris antar-jemput & ongkir hilang', () => {
    const t = buildNotaText({ ...order, jenis_antar: 'ambil_sendiri', ongkir: 0, total: 65000 }, details, pelanggan, MAP);
    expect(t).toContain('Subtotal : Rp65.000\n*TOTAL   : Rp65.000*');
    expect(t).not.toContain('Antar-jemput');
    expect(t).not.toContain('Ongkir');
  });
  it('wa_url ter-encode', () => {
    const url = buildWaUrl('081234567890', LAMPIRAN_B);
    expect(url.startsWith('https://wa.me/6281234567890?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1])).toBe(LAMPIRAN_B);
  });
});

describe('calcSummary (F-11)', () => {
  const data = {
    Layanan: LAYANAN,
    Pengguna: [
      { id_pengguna: 'USR-01', nama: 'Owner' },
      { id_pengguna: 'USR-02', nama: 'Dimas' },
      { id_pengguna: 'USR-03', nama: 'Sari' },
    ],
    Order: [
      // Selesai di periode, antar_berbayar
      { id_order: 'PTL-261102-001', tanggal_masuk: '2026-11-02', jenis_antar: 'antar_berbayar', subtotal: 65000, ongkir: 10000, total: 75000, status: 'Selesai', tanggal_selesai: '2026-11-03T10:00:00+07:00' },
      // Selesai di periode, ambil_sendiri
      { id_order: 'PTL-261103-001', tanggal_masuk: '2026-11-03', jenis_antar: 'ambil_sendiri', subtotal: 25000, ongkir: 0, total: 25000, status: 'Selesai', tanggal_selesai: '2026-11-03T15:00:00+07:00' },
      // Masuk Oktober, selesai November → pendapatan November (BR-09), jenis_antar tidak dihitung
      { id_order: 'PTL-261031-001', tanggal_masuk: '2026-10-31', jenis_antar: 'antar_gratis', subtotal: 20000, ongkir: 0, total: 20000, status: 'Selesai', tanggal_selesai: '2026-11-01T09:00:00+07:00' },
      // Masuk November, selesai Desember → di luar periode pendapatan
      { id_order: 'PTL-261130-001', tanggal_masuk: '2026-11-30', jenis_antar: 'antar_gratis', subtotal: 40000, ongkir: 0, total: 40000, status: 'Selesai', tanggal_selesai: '2026-12-01T09:00:00+07:00' },
      // Proses
      { id_order: 'PTL-261105-001', tanggal_masuk: '2026-11-05', jenis_antar: 'ambil_sendiri', subtotal: 25000, ongkir: 0, total: 25000, status: 'Proses', tanggal_selesai: '' },
    ],
    Detail_Order: [
      { id_detail: 'PTL-261102-001-01', id_order: 'PTL-261102-001', id_layanan: 'LAY-002', harga: 25000, fee_teknisi: 7500 },
      { id_detail: 'PTL-261102-001-02', id_order: 'PTL-261102-001', id_layanan: 'LAY-012', harga: 40000, fee_teknisi: 12000 },
      { id_detail: 'PTL-261103-001-01', id_order: 'PTL-261103-001', id_layanan: 'LAY-002', harga: 25000, fee_teknisi: 7500 },
      { id_detail: 'PTL-261031-001-01', id_order: 'PTL-261031-001', id_layanan: 'LAY-001', harga: 20000, fee_teknisi: 6000 },
      { id_detail: 'PTL-261130-001-01', id_order: 'PTL-261130-001', id_layanan: 'LAY-012', harga: 40000, fee_teknisi: 12000 },
      { id_detail: 'PTL-261105-001-01', id_order: 'PTL-261105-001', id_layanan: 'LAY-002', harga: 25000, fee_teknisi: 7500 },
    ],
    Fee_Staf: [
      { id_fee: 'FEE-PTL-261102-001-01', id_order: 'PTL-261102-001', id_pengguna: 'USR-02', jenis: 'fee', nominal: 7500, tanggal: '2026-11-03' },
      { id_fee: 'FEE-PTL-261102-001-02', id_order: 'PTL-261102-001', id_pengguna: 'USR-03', jenis: 'fee', nominal: 12000, tanggal: '2026-11-03' },
      { id_fee: 'FEE-PTL-261102-001-03', id_order: 'PTL-261102-001', id_pengguna: 'USR-03', jenis: 'ongkir', nominal: 10000, tanggal: '2026-11-03' },
      { id_fee: 'FEE-PTL-261103-001-01', id_order: 'PTL-261103-001', id_pengguna: 'USR-02', jenis: 'fee', nominal: 7500, tanggal: '2026-11-03' },
      { id_fee: 'FEE-PTL-261031-001-01', id_order: 'PTL-261031-001', id_pengguna: 'USR-02', jenis: 'fee', nominal: 6000, tanggal: '2026-11-01' },
      { id_fee: 'FEE-PTL-261130-001-01', id_order: 'PTL-261130-001', id_pengguna: 'USR-03', jenis: 'fee', nominal: 12000, tanggal: '2026-12-01' },
    ],
    Pengeluaran: [
      { id_pengeluaran: 'EXP-261102-001', tanggal: '2026-11-02', kategori: 'Bahan & sabun', nominal: 85000 },
      { id_pengeluaran: 'EXP-261110-001', tanggal: '2026-11-10', kategori: 'Listrik & air', nominal: 150000 },
      { id_pengeluaran: 'EXP-261111-001', tanggal: '2026-11-11', kategori: 'Bahan & sabun', nominal: 15000 },
      { id_pengeluaran: 'EXP-261201-001', tanggal: '2026-12-01', kategori: 'Sewa', nominal: 500000 },
    ],
  };
  const s = calcSummary(data, '2026-11-01', '2026-11-30');

  it('ringkasan & laba = subtotal − fee − pengeluaran (ongkir bukan pendapatan)', () => {
    // pendapatan 65000 + 25000 + 20000 = 110000; fee 7500+12000+7500+6000 = 33000; pengeluaran 250000
    expect(s.ringkasan).toEqual({
      order_selesai: 3,
      pendapatan: 110000,
      total_ongkir: 10000,
      total_fee: 33000,
      total_pengeluaran: 250000,
      laba_bersih: 110000 - 33000 - 250000,
      order_proses: 1,
    });
  });
  it('pendapatan harian lengkap 30 hari', () => {
    expect(s.pendapatan_harian).toHaveLength(30);
    expect(s.pendapatan_harian[0]).toEqual({ tanggal: '2026-11-01', pendapatan: 20000 });
    expect(s.pendapatan_harian[2]).toEqual({ tanggal: '2026-11-03', pendapatan: 90000 });
    expect(s.pendapatan_harian[29]).toEqual({ tanggal: '2026-11-30', pendapatan: 0 });
  });
  it('pengeluaran per kategori', () => {
    expect(s.pengeluaran_kategori).toEqual([
      { kategori: 'Listrik & air', nominal: 150000 },
      { kategori: 'Bahan & sabun', nominal: 100000 },
    ]);
  });
  it('rekap fee & ongkir per orang (urut total fee+ongkir menurun)', () => {
    expect(s.rekap_staf).toEqual([
      { id_pengguna: 'USR-03', nama: 'Sari', fee: 12000, ongkir: 10000 },
      { id_pengguna: 'USR-02', nama: 'Dimas', fee: 21000, ongkir: 0 },
    ]);
  });
  it('layanan terlaris dari order Selesai di periode', () => {
    expect(s.layanan_terlaris).toEqual([
      { id_layanan: 'LAY-002', nama_layanan: 'Fast Clean White', jumlah: 2, pendapatan: 50000 },
      { id_layanan: 'LAY-012', nama_layanan: 'Unyellowing', jumlah: 1, pendapatan: 40000 },
      { id_layanan: 'LAY-001', nama_layanan: 'Fast Clean', jumlah: 1, pendapatan: 20000 },
    ]);
  });
  it('rekap jenis antar berdasarkan tanggal_masuk', () => {
    expect(s.jenis_antar).toEqual({ ambil_sendiri: 2, antar_gratis: 1, antar_berbayar: 1 });
  });
});

it('AREA_GRATIS_KETERANGAN belum diisi (menunggu owner)', () => {
  expect(AREA_GRATIS_KETERANGAN).toBe('');
});
