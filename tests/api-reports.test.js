// Uji router Tahap 8 (pengeluaran, fee saya, laporan, ekspor) dengan sheets.js di-mock.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

const store = { Pengguna: [], Layanan: [], Pelanggan: [], Order: [], Detail_Order: [], Fee_Staf: [], Pengeluaran: [] };
const calls = { batchGet: [], append: [] };

vi.mock('../server/sheets.js', () => ({
  batchGet: vi.fn(async (_env, names) => {
    calls.batchGet.push(names);
    return Object.fromEntries(names.map((n) => [n, (store[n] || []).map((r) => ({ ...r }))]));
  }),
  appendRows: vi.fn(async (_env, sheet, rows) => {
    calls.append.push(sheet);
    store[sheet].push(...rows.map((r) => ({ ...r })));
  }),
  batchUpdate: vi.fn(),
  batchWrite: vi.fn(async (_env, { append = {} }) => {
    for (const [sheet, rows] of Object.entries(append)) store[sheet].push(...rows.map((r) => ({ ...r })));
  }),
}));

const { onRequest } = await import('../functions/api/[[path]].js');
const { hashPassword, signSession } = await import('../server/auth.js');
const { buildExportSheets, calcSummary } = await import('../server/rules.js');

const env = { SESSION_SECRET: 'rahasia-sesi-uji-panjang-sekali' };
const cookies = {};

async function call(method, path, { body, as = 'owner' } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (as) headers.Cookie = cookies[as];
  const request = new Request(`https://patula.test/api/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await onRequest({ request, env });
  return { status: res.status, body: await res.json() };
}

beforeAll(async () => {
  const hash = await hashPassword('rahasia123');
  store.Pengguna = [
    { id_pengguna: 'USR-01', nama: 'Rina', username: 'owner', password_hash: hash, peran: 'owner', no_hp: '', aktif: true },
    { id_pengguna: 'USR-02', nama: 'Dimas', username: 'staf1', password_hash: hash, peran: 'staf', no_hp: '', aktif: true },
    { id_pengguna: 'USR-03', nama: 'Sari', username: 'staf2', password_hash: hash, peran: 'staf', no_hp: '', aktif: true },
  ];
  for (const u of store.Pengguna) cookies[u.username] = `patula_session=${await signSession(u, env.SESSION_SECRET)}`;
});

const order = (id, over = {}) => ({
  id_order: id, tanggal_masuk: '2026-11-10', id_pelanggan: 'PLG-0001', id_penginput: 'USR-02', id_pengantar: '',
  jenis_antar: 'ambil_sendiri', subtotal: 100000, ongkir: 0, total: 100000, metode_bayar: 'Cash',
  status: 'Selesai', tanggal_selesai: '2026-11-12', dibuat_pada: '2026-11-10T09:00:00+07:00', ...over,
});

beforeEach(() => {
  calls.batchGet.length = 0;
  calls.append.length = 0;
  store.Layanan = [{ id_layanan: 'LAY-001', nama_layanan: 'Fast Clean', harga: 50000, fee_teknisi: 15000, aktif: true }];
  store.Pelanggan = [{ id_pelanggan: 'PLG-0001', nama: 'Budi', no_hp: '6281211110001', alamat: '' }];
  store.Order = [
    order('PTL-261110-001'),
    order('PTL-261111-001', { jenis_antar: 'antar_berbayar', ongkir: 10000, total: 110000, id_pengantar: 'USR-03', subtotal: 100000, tanggal_selesai: '2026-11-15' }),
    order('PTL-261112-001', { status: 'Proses', tanggal_selesai: '', subtotal: 50000, total: 50000 }),
    order('PTL-261001-001', { tanggal_masuk: '2026-10-01', tanggal_selesai: '2026-10-03' }),
  ];
  store.Detail_Order = ['PTL-261110-001', 'PTL-261111-001'].flatMap((id) =>
    [1, 2].map((n) => ({ id_detail: `${id}-0${n}`, id_order: id, id_layanan: 'LAY-001', id_teknisi: 'USR-02', jenis_barang: 'x', harga: 50000, fee_teknisi: 15000, foto_key: '' })));
  store.Fee_Staf = [
    { id_fee: 'FEE-PTL-261110-001-01', id_order: 'PTL-261110-001', id_pengguna: 'USR-02', jenis: 'fee', nominal: 30000, tanggal: '2026-11-12' },
    { id_fee: 'FEE-PTL-261111-001-01', id_order: 'PTL-261111-001', id_pengguna: 'USR-02', jenis: 'fee', nominal: 30000, tanggal: '2026-11-15' },
    { id_fee: 'FEE-PTL-261111-001-02', id_order: 'PTL-261111-001', id_pengguna: 'USR-03', jenis: 'ongkir', nominal: 10000, tanggal: '2026-11-15' },
    { id_fee: 'FEE-PTL-261001-001-01', id_order: 'PTL-261001-001', id_pengguna: 'USR-02', jenis: 'fee', nominal: 99000, tanggal: '2026-10-03' },
  ];
  store.Pengeluaran = [
    { id_pengeluaran: 'EXP-261105-001', tanggal: '2026-11-05', kategori: 'Sewa', nominal: 70000, keterangan: '', id_pencatat: 'USR-01', dibuat_pada: '' },
    { id_pengeluaran: 'EXP-261106-001', tanggal: '2026-11-06', kategori: 'Transport', nominal: 20000, keterangan: 'bensin', id_pencatat: 'USR-02', dibuat_pada: '' },
  ];
});

const Q = 'from=2026-11-01&to=2026-11-30';

describe('GET /api/reports', () => {
  it('angka sama dengan hitungan manual', async () => {
    const r = await call('GET', `reports?${Q}`);
    expect(r.status).toBe(200);
    expect(r.body.ringkasan).toEqual({
      order_selesai: 2, pendapatan: 200000, total_ongkir: 10000, total_fee: 60000,
      total_pengeluaran: 90000, laba_bersih: 50000, order_proses: 1,
    });
  });

  it('staf 403, tanpa sesi 401', async () => {
    expect((await call('GET', `reports?${Q}`, { as: 'staf1' })).status).toBe(403);
    expect((await call('GET', `reports/export?${Q}`, { as: 'staf1' })).status).toBe(403);
    expect((await call('GET', `reports?${Q}`, { as: null })).status).toBe(401);
  });

  it('periode tidak valid → 400', async () => {
    expect((await call('GET', 'reports?from=2026-11-30&to=2026-11-01')).status).toBe(400);
    expect((await call('GET', 'reports?from=abc')).status).toBe(400);
  });

  it('di-cache; cache dikosongkan saat ada pengeluaran baru', async () => {
    await call('GET', `reports?${Q}`);
    calls.batchGet.length = 0;
    const hit = await call('GET', `reports?${Q}`);
    expect(hit.body.ringkasan.total_pengeluaran).toBe(90000);
    expect(calls.batchGet).toEqual([['Pengguna']]); // hanya cek sesi

    await call('POST', 'expenses', { body: { kategori: 'Peralatan', nominal: 10000, tanggal: '2026-11-20' } });
    const fresh = await call('GET', `reports?${Q}`);
    expect(fresh.body.ringkasan.total_pengeluaran).toBe(100000);
  });
});

describe('GET /api/reports/export', () => {
  it('JSON 4 sheet dengan kunci Indonesia & uang angka', async () => {
    const r = await call('GET', `reports/export?${Q}`);
    expect(r.status).toBe(200);
    expect(r.body.periode).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(Object.keys(r.body.sheets)).toEqual(['Ringkasan', 'Order', 'Pengeluaran', 'Fee']);
    expect(r.body.sheets.Ringkasan.find((x) => x.Keterangan === 'Laba bersih').Nilai).toBe(50000);
    expect(r.body.sheets.Order).toHaveLength(2);
    expect(r.body.sheets.Order[1]).toMatchObject({
      'No. Nota': 'PTL-261111-001', Pelanggan: 'Budi', 'Jumlah Item': 2, Total: 110000, Pengantar: 'Sari',
    });
    expect(r.body.sheets.Pengeluaran[1]).toMatchObject({ Kategori: 'Transport', Nominal: 20000, Pencatat: 'Dimas' });
    expect(r.body.sheets.Fee).toHaveLength(3);
    expect(r.body.sheets.Fee[2]).toMatchObject({ Nama: 'Sari', Jenis: 'ongkir', Nominal: 10000 });
  });

  it('ringkasan ekspor konsisten dengan calcSummary', () => {
    const data = { ...store, Order: store.Order };
    const s = calcSummary(data, '2026-11-01', '2026-11-30');
    const e = buildExportSheets(data, '2026-11-01', '2026-11-30');
    expect(e.Ringkasan.find((x) => x.Keterangan === 'Pendapatan').Nilai).toBe(s.ringkasan.pendapatan);
  });
});

describe('/api/expenses', () => {
  it('owner melihat semua pengeluaran', async () => {
    const owner = await call('GET', `expenses?${Q}`);
    expect(owner.body.expenses.map((e) => e.id_pengeluaran)).toEqual(['EXP-261106-001', 'EXP-261105-001']);
    expect(owner.body.kategori).toHaveLength(7);
  });

  it('staf 403 (menu pengeluaran khusus owner), tanpa sesi 401', async () => {
    expect((await call('GET', `expenses?${Q}`, { as: 'staf1' })).status).toBe(403);
    expect((await call('POST', 'expenses', { as: 'staf2', body: { kategori: 'Gaji', nominal: 5000 } })).status).toBe(403);
    expect((await call('GET', 'expenses', { as: null })).status).toBe(401);
  });

  it('POST valid → 201, id urut per hari, tanggal default hari ini', async () => {
    const r = await call('POST', 'expenses', { body: { kategori: 'Gaji', nominal: 5000, keterangan: ' kas ' } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ kategori: 'Gaji', nominal: 5000, keterangan: 'kas', id_pencatat: 'USR-01', nama_pencatat: 'Rina' });
    expect(r.body.id_pengeluaran).toMatch(/^EXP-\d{6}-001$/);
    expect(calls.append).toEqual(['Pengeluaran']);
  });

  it.each([
    [{ kategori: 'Lainnya', nominal: 1000 }],
    [{ kategori: 'Sewa', nominal: 0 }],
    [{ kategori: 'Sewa', nominal: -5 }],
    [{ kategori: 'Sewa', nominal: '1000' }],
    [{ kategori: 'Sewa', nominal: 10.5 }],
    [{ kategori: 'Sewa', nominal: 1000, tanggal: '2026-13-40' }],
  ])('POST tidak valid → 400 %j', async (body) => {
    const r = await call('POST', 'expenses', { body });
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTruthy();
  });

  it('tanpa sesi 401', async () => {
    expect((await call('GET', 'expenses', { as: null })).status).toBe(401);
    expect((await call('POST', 'expenses', { as: null, body: { kategori: 'Sewa', nominal: 1000 } })).status).toBe(401);
  });
});

describe('GET /api/fees/me', () => {
  it('hanya milik pengguna login, dalam periode', async () => {
    const dimas = await call('GET', `fees/me?${Q}`, { as: 'staf1' });
    expect(dimas.body).toMatchObject({ total_fee: 60000, total_ongkir: 0, total: 60000 });
    expect(dimas.body.rincian.map((x) => x.id_fee)).toEqual(['FEE-PTL-261111-001-01', 'FEE-PTL-261110-001-01']);
    const sari = await call('GET', `fees/me?${Q}`, { as: 'staf2' });
    expect(sari.body).toMatchObject({ total_fee: 0, total_ongkir: 10000, total: 10000 });
    expect(sari.body.rincian).toEqual([
      { id_fee: 'FEE-PTL-261111-001-02', id_order: 'PTL-261111-001', jenis: 'ongkir', nominal: 10000, tanggal: '2026-11-15' },
    ]);
  });

  it('owner juga hanya melihat miliknya', async () => {
    const r = await call('GET', `fees/me?${Q}`);
    expect(r.body.rincian).toEqual([]);
  });

  it('default bulan ini & maks 1 batchGet', async () => {
    const r = await call('GET', 'fees/me');
    expect(r.status).toBe(200);
    expect(r.body.from).toMatch(/^\d{4}-\d{2}-01$/);
    expect(calls.batchGet).toHaveLength(1);
  });
});
