// Uji router Tahap 6 (order) dengan sheets.js di-mock.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

const store = { Pengguna: [], Layanan: [], Pelanggan: [], Order: [], Detail_Order: [], Fee_Staf: [] };
const calls = { batchGet: 0, batchWrite: [], batchUpdate: [] };
const hooks = { racing: null };

const withRow = (r, i) => {
  const o = { ...r };
  Object.defineProperty(o, '_row', { value: i + 2, enumerable: false });
  return o;
};

vi.mock('../server/sheets.js', () => ({
  batchGet: vi.fn(async (_env, names) => {
    calls.batchGet++;
    return Object.fromEntries(names.map((n) => [n, (store[n] || []).map(withRow)]));
  }),
  appendRows: vi.fn(),
  batchUpdate: vi.fn(async (_env, data) => {
    calls.batchUpdate.push(...data);
    for (const d of data) Object.assign(store[d.sheet][d.row - 2], d.values);
  }),
  batchWrite: vi.fn(async (_env, { append = {}, update = [], remove = [] }) => {
    calls.batchWrite.push({ append, update, remove });
    for (const d of update) Object.assign(store[d.sheet][d.row - 2], d.values);
    if (hooks.racing) {
      // order saingan dengan id sama tertulis lebih dulu
      store.Order.push(...hooks.racing.Order);
      store.Detail_Order.push(...hooks.racing.Detail_Order);
      hooks.racing = null;
    }
    for (const [sheet, rows] of Object.entries(append)) store[sheet].push(...rows.map((r) => ({ ...r })));
    for (const r of [...remove].sort((a, b) => b.row - a.row)) store[r.sheet].splice(r.row - 2, 1);
  }),
}));

const { onRequest } = await import('../functions/api/[[path]].js');
const { hashPassword, signSession } = await import('../server/auth.js');
const { todayJakarta, yymmdd } = await import('../server/rules.js');

const env = { SESSION_SECRET: 'rahasia-sesi-uji-panjang-sekali' };
const cookies = {};
const today = todayJakarta();
const idNota = (n) => `PTL-${yymmdd(today)}-${String(n).padStart(3, '0')}`;

async function call(method, path, { body, as = 'staf1' } = {}) {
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

const orderBody = (over = {}) => ({
  id_pelanggan: 'PLG-0001',
  items: [
    { id_layanan: 'LAY-001', jenis_barang: 'Sneakers putih' },
    { id_layanan: 'LAY-002', jenis_barang: 'Sol', id_teknisi: null },
  ],
  jenis_antar: 'antar_berbayar',
  ongkir: 10000,
  id_pengantar: 'USR-03',
  metode_bayar: 'QRIS',
  ...over,
});

beforeAll(async () => {
  const h = await hashPassword('rahasia123');
  const users = [
    ['USR-01', 'Owner', 'owner', 'owner'],
    ['USR-02', 'Dimas', 'staf1', 'staf'],
    ['USR-03', 'Sari', 'staf2', 'staf'],
    ['USR-04', 'Lama', 'staf3', 'staf'],
  ];
  store.Pengguna = users.map(([id, nama, username, peran]) => ({
    id_pengguna: id, nama, username, password_hash: h, peran, no_hp: '', aktif: id !== 'USR-04',
  }));
  for (const u of store.Pengguna) cookies[u.username] = `patula_session=${await signSession(u, env.SESSION_SECRET)}`;
});

beforeEach(() => {
  store.Layanan = [
    { id_layanan: 'LAY-001', nama_layanan: 'Fast Clean White', harga: 25000, fee_teknisi: 7500, aktif: true },
    { id_layanan: 'LAY-002', nama_layanan: 'Unyellowing', harga: 40000, fee_teknisi: 12000, aktif: true },
    { id_layanan: 'LAY-003', nama_layanan: 'Lama', harga: 10000, fee_teknisi: 3000, aktif: false },
  ];
  store.Pelanggan = [
    { id_pelanggan: 'PLG-0001', nama: 'Budi', no_hp: '6281211110001', alamat: 'Jl. Taman Siswa', dibuat_pada: '2026-11-01T10:00:00+07:00' },
    { id_pelanggan: 'PLG-0002', nama: 'Ani', no_hp: '6285700000002', alamat: '', dibuat_pada: '2026-11-02T10:00:00+07:00' },
  ];
  store.Order = [];
  store.Detail_Order = [];
  store.Fee_Staf = [];
  calls.batchGet = 0;
  calls.batchWrite = [];
  calls.batchUpdate = [];
  hooks.racing = null;
});

describe('POST /api/orders', () => {
  it('contoh PRD §11: total, id, detail, 1 tulis, wa_url Lampiran B', async () => {
    const r = await call('POST', 'orders', { body: orderBody() });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      id_order: idNota(1),
      subtotal: 65000,
      jenis_antar: 'antar_berbayar',
      ongkir: 10000,
      total: 75000,
      items: [
        { id_detail: `${idNota(1)}-01`, harga: 25000, fee_teknisi: 7500 },
        { id_detail: `${idNota(1)}-02`, harga: 40000, fee_teknisi: 12000 }, // BR-17: job belum diambil → fee terlihat
      ],
    });
    expect(r.body.wa_url.startsWith('https://wa.me/6281211110001?text=')).toBe(true);
    const teks = decodeURIComponent(r.body.wa_url.split('text=')[1]);
    expect(teks).toContain('*NOTA PATULA.CO*');
    expect(teks).toContain(`No. Nota : ${idNota(1)}`);
    expect(teks).toContain('*TOTAL   : Rp75.000*');
    expect(teks).toContain('Status: Sedang diproses');

    expect(calls.batchWrite).toHaveLength(1); // Order + Detail_Order satu tulis
    expect(Object.keys(calls.batchWrite[0].append)).toEqual(['Order', 'Detail_Order']);
    expect(store.Order[0]).toMatchObject({ status: 'Proses', id_penginput: 'USR-02', tanggal_masuk: today, tanggal_selesai: '' });
    expect(store.Detail_Order.map((d) => d.id_teknisi)).toEqual(['', '']); // BR-17: teknisi tidak diisi saat input
  });

  it('BR-15: dua treatment satu barang berbagi id_barang; barang lain beda', async () => {
    const r = await call('POST', 'orders', {
      body: orderBody({
        jenis_antar: 'ambil_sendiri', ongkir: 0, id_pengantar: null,
        items: [
          { id_layanan: 'LAY-001', jenis_barang: 'Sneakers putih', barang_ke: 1 },
          { id_layanan: 'LAY-002', jenis_barang: 'Sneakers putih', barang_ke: 1 },
          { id_layanan: 'LAY-001', jenis_barang: 'Sepatu hitam', barang_ke: 2 },
        ],
      }),
    });
    expect(r.status).toBe(201);
    expect(r.body.items.map((i) => i.id_barang)).toEqual([`${idNota(1)}-B1`, `${idNota(1)}-B1`, `${idNota(1)}-B2`]);
    expect(store.Detail_Order.map((d) => d.id_barang)).toEqual([`${idNota(1)}-B1`, `${idNota(1)}-B1`, `${idNota(1)}-B2`]);
    const det = await call('GET', `orders/${idNota(1)}`, { user: 'owner' });
    expect(det.body.items.map((i) => i.id_barang)).toEqual([`${idNota(1)}-B1`, `${idNota(1)}-B1`, `${idNota(1)}-B2`]);
  });

  it('BR-15: jenis_barang beda dalam satu barang → 400, tidak ada yang ditulis', async () => {
    const r = await call('POST', 'orders', {
      body: orderBody({
        items: [
          { id_layanan: 'LAY-001', jenis_barang: 'A', barang_ke: 1 },
          { id_layanan: 'LAY-002', jenis_barang: 'B', barang_ke: 1 },
        ],
      }),
    });
    expect(r.status).toBe(400);
    expect(calls.batchWrite).toHaveLength(0);
  });

  it('nomor nota urut per hari dan tidak percaya angka dari browser', async () => {
    await call('POST', 'orders', { body: orderBody() });
    const r = await call('POST', 'orders', {
      body: orderBody({ subtotal: 1, total: 1, items: [{ id_layanan: 'LAY-001', harga: 1, fee_teknisi: 99999 }], jenis_antar: 'ambil_sendiri', ongkir: 0, id_pengantar: null }),
    });
    expect(r.body.id_order).toBe(idNota(2));
    expect(r.body).toMatchObject({ subtotal: 25000, total: 25000, items: [{ harga: 25000 }] });
  });

  it.each([
    ['tanpa item', { items: [] }],
    ['pelanggan tidak ada', { id_pelanggan: 'PLG-9999' }],
    ['layanan tidak ada', { items: [{ id_layanan: 'LAY-999' }] }],
    ['layanan nonaktif', { items: [{ id_layanan: 'LAY-003' }] }],
    ['metode bayar salah', { metode_bayar: 'Kredit' }],
    ['metode bayar kosong', { metode_bayar: undefined }],
    ['ambil sendiri tapi ongkir > 0', { jenis_antar: 'ambil_sendiri', id_pengantar: null }],
    ['antar berbayar tanpa ongkir', { ongkir: 0 }],
    ['ongkir bukan integer', { ongkir: '10000' }],
    ['antar tanpa pengantar', { id_pengantar: null }],
    ['pengantar nonaktif', { id_pengantar: 'USR-04' }],
    ['BR-17: teknisi diisi saat input', { items: [{ id_layanan: 'LAY-001', id_teknisi: 'USR-02' }] }],
  ])('400: %s', async (_n, over) => {
    const r = await call('POST', 'orders', { body: orderBody(over) });
    expect(r.status).toBe(400);
    expect(typeof r.body.error).toBe('string');
    expect(store.Order).toHaveLength(0);
  });

  it('401 tanpa sesi', async () => {
    expect((await call('POST', 'orders', { body: orderBody(), as: null })).status).toBe(401);
  });

  it('id dobel: order yang tertulis belakangan diberi sufiks -B (order + detail)', async () => {
    hooks.racing = {
      Order: [{ id_order: idNota(1), id_penginput: 'USR-03', dibuat_pada: 'lain', status: 'Proses', total: 1 }],
      Detail_Order: [{ id_detail: `${idNota(1)}-01`, id_order: idNota(1) }],
    };
    const r = await call('POST', 'orders', { body: orderBody() });
    expect(r.status).toBe(201);
    expect(r.body.id_order).toBe(`${idNota(1)}-B`);
    expect(r.body.items[0].id_detail).toBe(`${idNota(1)}-B-01`);
    expect(r.body.items.map((i) => i.id_barang)).toEqual([`${idNota(1)}-B-B1`, `${idNota(1)}-B-B2`]);
    expect(store.Detail_Order.slice(1).map((d) => d.id_barang)).toEqual([`${idNota(1)}-B-B1`, `${idNota(1)}-B-B2`]);
    expect(store.Order.map((o) => o.id_order)).toEqual([idNota(1), `${idNota(1)}-B`]);
    expect(store.Detail_Order.map((d) => d.id_detail)).toEqual([idNota(1) + '-01', `${idNota(1)}-B-01`, `${idNota(1)}-B-02`]);
    expect(decodeURIComponent(r.body.wa_url)).toContain(`No. Nota : ${idNota(1)}-B`);
  });
});

describe('GET /api/orders & /api/orders/:id & nota', () => {
  let id1;
  let id2;
  beforeEach(async () => {
    id1 = (await call('POST', 'orders', { body: orderBody() })).body.id_order;
    id2 = (
      await call('POST', 'orders', {
        as: 'staf2',
        body: orderBody({ id_pelanggan: 'PLG-0002', items: [{ id_layanan: 'LAY-002' }], jenis_antar: 'antar_gratis', ongkir: 0, id_pengantar: 'USR-02', metode_bayar: 'Cash' }),
      })
    ).body.id_order;
    store.Detail_Order[0].id_teknisi = 'USR-02'; // diambil Dimas
    store.Order[0].dibuat_pada = '2026-11-19T09:00:00+07:00';
    store.Order[1].dibuat_pada = '2026-11-19T10:00:00+07:00';
    calls.batchGet = 0;
  });

  it('daftar: terbaru di atas, ringkasan, 1 batchGet', async () => {
    const r = await call('GET', 'orders');
    expect(r.status).toBe(200);
    expect(calls.batchGet).toBe(1);
    expect(r.body.orders.map((o) => o.id_order)).toEqual([id2, id1]);
    expect(r.body.orders[1]).toMatchObject({
      jumlah_item: 2,
      jumlah_sudah: 0,
      ringkasan_item: 'Fast Clean White, Unyellowing',
      nama_pengantar: 'Sari',
      pelanggan: { nama: 'Budi', no_hp: '6281211110001' },
    });
  });

  it('filter status, q (nota/nama/HP), pengantar=me, tanggal', async () => {
    await call('PATCH', `orders/${id2}`, {
      as: 'owner',
      body: { status: 'Selesai', items: [{ id_detail: `${id2}-01`, id_teknisi: 'USR-02', status_kerja: 'Sudah' }] },
    });
    const ids = async (qs, as) => (await call('GET', `orders?${qs}`, { as })).body.orders.map((o) => o.id_order);
    expect(await ids('status=Selesai')).toEqual([id2]);
    expect(await ids('status=Proses')).toEqual([id1]);
    expect(await ids('q=budi')).toEqual([id1]);
    expect(await ids(`q=${id2.slice(-7)}`)).toEqual([id2]);
    expect(await ids('q=0857-0000')).toEqual([id2]);
    expect(await ids('pengantar=me', 'staf2')).toEqual([id1]);
    expect(await ids('pengantar=me', 'staf1')).toEqual([id2]);
    expect(await ids(`from=${today}&to=${today}`)).toHaveLength(2);
    expect(await ids('from=2020-01-01&to=2020-01-31')).toEqual([]);
    expect((await call('GET', 'orders?status=Lain')).status).toBe(400);
    expect((await call('GET', 'orders?from=19-11-2026')).status).toBe(400);
  });

  it('detail: item, nama teknisi/pengantar/penginput; 404', async () => {
    const r = await call('GET', `orders/${id1}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nama_penginput: 'Dimas', nama_pengantar: 'Sari', pelanggan: { alamat: 'Jl. Taman Siswa' } });
    expect(r.body.items[0]).toMatchObject({ nama_layanan: 'Fast Clean White', nama_teknisi: 'Dimas', foto_key: '', status_kerja: 'Belum' });
    expect(r.body.items[1]).toMatchObject({ id_teknisi: null, nama_teknisi: null, fee_teknisi: 12000 });
    expect((await call('GET', 'orders/PTL-000000-999')).status).toBe(404);
  });

  it('BR-11: staf hanya melihat fee item miliknya; owner melihat semua', async () => {
    store.Detail_Order[1].id_teknisi = 'USR-03';
    const fees = async (as) => (await call('GET', `orders/${id1}`, { as })).body.items.map((i) => i.fee_teknisi);
    expect(await fees('staf1')).toEqual([7500, undefined]);
    expect(await fees('staf2')).toEqual([undefined, 12000]);
    expect(await fees('owner')).toEqual([7500, 12000]);
    // balasan PATCH memakai aturan yang sama
    const r = await call('PATCH', `orders/${id1}`, { as: 'staf2', body: { metode_bayar: 'Cash' } });
    expect(r.body.items.map((i) => i.fee_teknisi)).toEqual([undefined, 12000]);
  });

  it('nota: teks Lampiran B + wa_url', async () => {
    const r = await call('GET', `orders/${id1}/nota`);
    expect(r.status).toBe(200);
    expect(r.body.text).toContain('1. Fast Clean White – Sneakers putih\n   Rp25.000');
    expect(r.body.text).toContain('Antar-jemput: Luar area\nOngkir   : Rp10.000');
    expect(r.body.wa_url).toBe(`https://wa.me/6281211110001?text=${encodeURIComponent(r.body.text)}`);
  });
});

describe('PATCH /api/orders/:id', () => {
  let id;
  beforeEach(async () => {
    id = (await call('POST', 'orders', { body: orderBody() })).body.id_order;
    store.Detail_Order[0].id_teknisi = 'USR-02'; // item 1 sudah diambil Dimas, item 2 masih tersedia
    calls.batchGet = 0;
    calls.batchWrite = [];
  });

  it('owner menunjuk teknisi, isi pengantar, metode selama Proses (1 batchGet, 1 tulis)', async () => {
    const r = await call('PATCH', `orders/${id}`, {
      as: 'owner',
      body: { items: [{ id_detail: `${id}-02`, id_teknisi: 'USR-03' }], id_pengantar: 'USR-02', metode_bayar: 'Cash' },
    });
    expect(r.status).toBe(200);
    expect(calls.batchGet).toBe(1);
    expect(calls.batchWrite).toHaveLength(1);
    expect(r.body).toMatchObject({ metode_bayar: 'Cash', id_pengantar: 'USR-02', nama_pengantar: 'Dimas', status: 'Proses' });
    expect(r.body.items[1]).toMatchObject({ id_teknisi: 'USR-03', nama_teknisi: 'Sari' });
    expect(store.Detail_Order[1].id_teknisi).toBe('USR-03');
  });

  it('validasi: item asing, teknisi nonaktif, pengantar pada ambil_sendiri, metode salah, body kosong', async () => {
    const bad = (body) => call('PATCH', `orders/${id}`, { as: 'owner', body }).then((r) => r.status);
    expect(await bad({ items: [{ id_detail: 'X-01', id_teknisi: 'USR-02' }] })).toBe(400);
    expect(await bad({ items: [{ id_detail: `${id}-02`, id_teknisi: 'USR-04' }] })).toBe(400);
    expect(await bad({ id_pengantar: null })).toBe(400); // antar_berbayar wajib pengantar
    expect(await bad({ metode_bayar: 'Kredit' })).toBe(400);
    expect(await bad({ status: 'Batal' })).toBe(400);
    expect(await bad({})).toBe(400);
    store.Order[0].jenis_antar = 'ambil_sendiri';
    store.Order[0].ongkir = 0;
    expect(await bad({ id_pengantar: 'USR-03' })).toBe(400);
  });

  // Owner menandai semua treatment sudah dikerjakan (setelah teknisi item 2 diisi).
  const siapQa = () =>
    call('PATCH', `orders/${id}`, {
      as: 'owner',
      body: {
        items: [
          { id_detail: `${id}-01`, status_kerja: 'Sudah' },
          { id_detail: `${id}-02`, id_teknisi: 'USR-02', status_kerja: 'Sudah' },
        ],
      },
    });

  it('Selesai ditolak bila ada item tanpa teknisi; tidak ada yang ditulis', async () => {
    const r = await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/teknisi/);
    expect(store.Order[0].status).toBe('Proses');
    expect(store.Fee_Staf).toHaveLength(0);
  });

  describe('BR-16: status pengerjaan per treatment', () => {
    it('order baru: semua treatment Belum', () => {
      expect(store.Detail_Order.map((d) => d.status_kerja)).toEqual(['Belum', 'Belum']);
    });

    it('teknisi menandai treatment miliknya Sudah lalu membatalkannya (1 tulis)', async () => {
      const r = await call('PATCH', `orders/${id}`, { body: { items: [{ id_detail: `${id}-01`, status_kerja: 'Sudah' }] } });
      expect(r.status).toBe(200);
      expect(r.body.items[0].status_kerja).toBe('Sudah');
      expect(r.body.status).toBe('Proses');
      expect(store.Detail_Order[0].status_kerja).toBe('Sudah');
      expect(calls.batchWrite).toHaveLength(1);
      await call('PATCH', `orders/${id}`, { body: { items: [{ id_detail: `${id}-01`, status_kerja: 'Belum' }] } });
      expect(store.Detail_Order[0].status_kerja).toBe('Belum');
    });

    it('staf lain tidak bisa menandai treatment milik orang lain (403); tanpa teknisi → 400; nilai salah → 400', async () => {
      const r = await call('PATCH', `orders/${id}`, { as: 'staf2', body: { items: [{ id_detail: `${id}-01`, status_kerja: 'Sudah' }] } });
      expect(r.status).toBe(403);
      expect(store.Detail_Order[0].status_kerja).toBe('Belum');
      expect((await call('PATCH', `orders/${id}`, { as: 'owner', body: { items: [{ id_detail: `${id}-02`, status_kerja: 'Sudah' }] } })).status).toBe(400);
      expect((await call('PATCH', `orders/${id}`, { body: { items: [{ id_detail: `${id}-01`, status_kerja: 'Selesai' }] } })).status).toBe(400);
      expect((await call('PATCH', `orders/${id}`, { body: { items: [{ id_detail: `${id}-01` }] } })).status).toBe(400);
    });

    it('owner bisa menandai atau mengembalikan (kerjakan ulang) treatment siapa pun', async () => {
      await call('PATCH', `orders/${id}`, { body: { items: [{ id_detail: `${id}-01`, status_kerja: 'Sudah' }] } });
      const r = await call('PATCH', `orders/${id}`, { as: 'owner', body: { items: [{ id_detail: `${id}-01`, status_kerja: 'Belum' }] } });
      expect(r.status).toBe(200);
      expect(store.Detail_Order[0].status_kerja).toBe('Belum');
    });

    it('ganti teknisi mengembalikan status ke Belum; teknisi sama tidak mengubah status', async () => {
      await call('PATCH', `orders/${id}`, { body: { items: [{ id_detail: `${id}-01`, status_kerja: 'Sudah' }] } });
      await call('PATCH', `orders/${id}`, { as: 'owner', body: { items: [{ id_detail: `${id}-01`, id_teknisi: 'USR-02' }] } });
      expect(store.Detail_Order[0].status_kerja).toBe('Sudah');
      await call('PATCH', `orders/${id}`, { as: 'owner', body: { items: [{ id_detail: `${id}-01`, id_teknisi: 'USR-03' }] } });
      expect(store.Detail_Order[0]).toMatchObject({ id_teknisi: 'USR-03', status_kerja: 'Belum' });
    });

    it('sel status_kerja kosong (data lama) dibaca sebagai Belum', async () => {
      store.Detail_Order[0].status_kerja = '';
      delete store.Detail_Order[1].status_kerja;
      const r = await call('GET', `orders/${id}`);
      expect(r.body.items.map((i) => i.status_kerja)).toEqual(['Belum', 'Belum']);
    });

    it('staf tidak bisa menyelesaikan order walau semua treatment Sudah (403)', async () => {
      await siapQa();
      const r = await call('PATCH', `orders/${id}`, { body: { status: 'Selesai' } });
      expect(r.status).toBe(403);
      expect(store.Order[0].status).toBe('Proses');
      expect(store.Fee_Staf).toHaveLength(0);
    });

    it('owner: Selesai ditolak bila masih ada treatment Belum (400)', async () => {
      await call('PATCH', `orders/${id}`, { as: 'owner', body: { items: [{ id_detail: `${id}-02`, id_teknisi: 'USR-02' }] } });
      const r = await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/belum ditandai sudah dikerjakan/);
      expect(store.Order[0].status).toBe('Proses');
    });
  });


  describe('BR-17: teknisi mengambil job sendiri', () => {
    const patch = (as, items) => call('PATCH', `orders/${id}`, { as, body: { items } });

    it('ambil: teknisi = akun yang login (1 tulis), fee lalu hanya terlihat pemiliknya', async () => {
      const r = await patch('staf2', [{ id_detail: `${id}-02`, ambil: true }]);
      expect(r.status).toBe(200);
      expect(r.body.items[1]).toMatchObject({ id_teknisi: 'USR-03', nama_teknisi: 'Sari', status_kerja: 'Belum', fee_teknisi: 12000 });
      expect(store.Detail_Order[1].id_teknisi).toBe('USR-03');
      expect(calls.batchWrite).toHaveLength(1);
      const lain = await call('GET', `orders/${id}`, { as: 'staf1' });
      expect(lain.body.items[1].fee_teknisi).toBeUndefined();
    });

    it('ambil job yang sudah diambil orang lain → 409 dengan nama; ambil job sendiri lagi tidak mengubah apa pun', async () => {
      const r = await patch('staf2', [{ id_detail: `${id}-01`, ambil: true }]);
      expect(r.status).toBe(409);
      expect(r.body.error).toBe('Job sudah diambil Dimas');
      expect(store.Detail_Order[0].id_teknisi).toBe('USR-02');
      await patch('staf1', [{ id_detail: `${id}-01`, status_kerja: 'Sudah' }]);
      expect((await patch('staf1', [{ id_detail: `${id}-01`, ambil: true }])).status).toBe(200);
      expect(store.Detail_Order[0].status_kerja).toBe('Sudah');
    });

    it('ambil lalu tandai Sudah dalam satu request', async () => {
      const r = await patch('staf2', [{ id_detail: `${id}-02`, ambil: true, status_kerja: 'Sudah' }]);
      expect(r.status).toBe(200);
      expect(store.Detail_Order[1]).toMatchObject({ id_teknisi: 'USR-03', status_kerja: 'Sudah' });
    });

    it('lepas: hanya job milik sendiri dan selama Belum', async () => {
      expect((await patch('staf2', [{ id_detail: `${id}-01`, lepas: true }])).status).toBe(403);
      await patch('staf1', [{ id_detail: `${id}-01`, status_kerja: 'Sudah' }]);
      const r = await patch('staf1', [{ id_detail: `${id}-01`, lepas: true }]);
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/Batalkan tanda sudah dikerjakan/);
      await patch('staf1', [{ id_detail: `${id}-01`, status_kerja: 'Belum' }]);
      expect((await patch('staf1', [{ id_detail: `${id}-01`, lepas: true }])).status).toBe(200);
      expect(store.Detail_Order[0].id_teknisi).toBe('');
    });

    it('staf tidak bisa menunjuk teknisi lewat id_teknisi (403), termasuk dirinya sendiri', async () => {
      expect((await patch('staf2', [{ id_detail: `${id}-02`, id_teknisi: 'USR-03' }])).status).toBe(403);
      expect((await patch('staf1', [{ id_detail: `${id}-01`, id_teknisi: null }])).status).toBe(403);
      expect(store.Detail_Order.map((d) => d.id_teknisi)).toEqual(['USR-02', '']);
    });

    it('owner memindahkan job ke staf lain (status kembali Belum)', async () => {
      await patch('staf1', [{ id_detail: `${id}-01`, status_kerja: 'Sudah' }]);
      expect((await patch('owner', [{ id_detail: `${id}-01`, id_teknisi: 'USR-03' }])).status).toBe(200);
      expect(store.Detail_Order[0]).toMatchObject({ id_teknisi: 'USR-03', status_kerja: 'Belum' });
    });

    it('ambil dan lepas sekaligus pada item yang sama → 400', async () => {
      expect((await patch('staf1', [{ id_detail: `${id}-02`, ambil: true, lepas: true }])).status).toBe(400);
    });

    it('order Selesai: job tidak bisa diambil staf (403)', async () => {
      await siapQa();
      await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } });
      store.Detail_Order[1].id_teknisi = '';
      expect((await patch('staf2', [{ id_detail: `${id}-02`, ambil: true }])).status).toBe(403);
    });

    it('daftar: job=tersedia & job=saya (hanya order Proses), jumlah_tersedia/jumlah_job_saya', async () => {
      const ids = async (qs, as = 'staf1') => (await call('GET', `orders?${qs}`, { as })).body.orders.map((o) => o.id_order);
      expect(await ids('job=tersedia')).toEqual([id]);
      expect(await ids('job=saya', 'staf1')).toEqual([id]);
      expect(await ids('job=saya', 'staf2')).toEqual([]);
      const list = (await call('GET', 'orders', { as: 'staf1' })).body.orders[0];
      expect(list).toMatchObject({ jumlah_tersedia: 1, jumlah_job_saya: 1 });
      await patch('staf2', [{ id_detail: `${id}-02`, ambil: true }]);
      expect(await ids('job=tersedia')).toEqual([]);
      expect(await ids('job=saya', 'staf2')).toEqual([id]);
      await patch('staf2', [{ id_detail: `${id}-02`, status_kerja: 'Sudah' }]);
      expect(await ids('job=saya', 'staf2')).toEqual([]); // sudah dikerjakan = bukan to-do lagi
      expect((await call('GET', 'orders?job=lain')).status).toBe(400);
    });
  });

  it('owner menyelesaikan: tanggal_selesai + baris Fee_Staf per teknisi + ongkir pengantar', async () => {
    await siapQa();
    calls.batchWrite = [];
    const r = await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'Selesai', tanggal_selesai: today });
    expect(calls.batchWrite).toHaveLength(1);
    expect(store.Fee_Staf).toEqual([
      { id_fee: `FEE-${id}-01`, id_order: id, id_pengguna: 'USR-02', jenis: 'fee', nominal: 19500, tanggal: today },
      { id_fee: `FEE-${id}-02`, id_order: id, id_pengguna: 'USR-03', jenis: 'ongkir', nominal: 10000, tanggal: today },
    ]);
    expect(store.Order[0]).toMatchObject({ status: 'Selesai', tanggal_selesai: today });
  });

  describe('setelah Selesai', () => {
    beforeEach(async () => {
      await siapQa();
      await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } });
    });

    it('staf tidak bisa mengubah atau membatalkan (403)', async () => {
      expect((await call('PATCH', `orders/${id}`, { body: { metode_bayar: 'Cash' } })).status).toBe(403);
      expect((await call('PATCH', `orders/${id}`, { body: { status: 'Proses' } })).status).toBe(403);
      expect((await call('PATCH', `orders/${id}`, { as: 'staf2', body: { status: 'Selesai' } })).status).toBe(403);
      expect(store.Order[0].status).toBe('Selesai');
      expect(store.Fee_Staf).toHaveLength(2);
    });

    it('owner: ubah data tanpa batal → 400; Selesai lagi → 400', async () => {
      expect((await call('PATCH', `orders/${id}`, { as: 'owner', body: { metode_bayar: 'Cash' } })).status).toBe(400);
      expect((await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } })).status).toBe(400);
    });

    it('owner membatalkan Selesai: status Proses, tanggal kosong, Fee_Staf order itu terhapus saja', async () => {
      store.Fee_Staf.push({ id_fee: 'FEE-LAIN-01', id_order: 'LAIN', id_pengguna: 'USR-02', jenis: 'fee', nominal: 1, tanggal: today });
      store.Fee_Staf.unshift({ id_fee: 'FEE-LAIN-00', id_order: 'LAIN', id_pengguna: 'USR-02', jenis: 'fee', nominal: 1, tanggal: today });
      const r = await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Proses' } });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ status: 'Proses', tanggal_selesai: '' });
      expect(store.Order[0]).toMatchObject({ status: 'Proses', tanggal_selesai: '' });
      expect(store.Fee_Staf.map((f) => f.id_fee)).toEqual(['FEE-LAIN-00', 'FEE-LAIN-01']);
    });

    it('batal + ubah teknisi dalam satu request, lalu Selesai ulang menulis fee baru', async () => {
      await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Proses', items: [{ id_detail: `${id}-02`, id_teknisi: 'USR-03' }] } });
      expect(store.Detail_Order[1].status_kerja).toBe('Belum'); // teknisi baru harus mengerjakan ulang
      expect((await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } })).status).toBe(400);
      await call('PATCH', `orders/${id}`, { as: 'staf2', body: { items: [{ id_detail: `${id}-02`, status_kerja: 'Sudah' }] } });
      const r = await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } });
      expect(r.status).toBe(200);
      expect(store.Fee_Staf.filter((f) => f.jenis === 'fee').map((f) => [f.id_pengguna, f.nominal])).toEqual([
        ['USR-02', 7500],
        ['USR-03', 12000],
      ]);
    });
  });

  it('404 dan 401', async () => {
    expect((await call('PATCH', 'orders/PTL-000000-999', { body: { metode_bayar: 'Cash' } })).status).toBe(404);
    expect((await call('PATCH', `orders/${id}`, { as: null, body: { metode_bayar: 'Cash' } })).status).toBe(401);
  });
});

describe('DELETE /api/orders/:id', () => {
  let id;
  beforeEach(async () => {
    id = (await call('POST', 'orders', { body: orderBody() })).body.id_order;
    calls.batchGet = 0;
    calls.batchWrite = [];
  });

  it('owner menghapus order Proses: Order + Detail_Order + Fee_Staf order itu hilang (1 tulis)', async () => {
    // Order lain + fee-nya harus tetap utuh.
    const lain = (await call('POST', 'orders', { body: orderBody({ id_pelanggan: 'PLG-0002' }) })).body.id_order;
    store.Fee_Staf.push({ id_fee: 'FEE-LAIN-01', id_order: lain, id_pengguna: 'USR-02', jenis: 'fee', nominal: 500, tanggal: today });
    store.Fee_Staf.unshift({ id_fee: `FEE-${id}-99`, id_order: id, id_pengguna: 'USR-02', jenis: 'fee', nominal: 900, tanggal: today });
    calls.batchGet = 0;
    calls.batchWrite = [];

    const r = await call('DELETE', `orders/${id}`, { as: 'owner' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, id_order: id });
    expect(calls.batchGet).toBe(1); // NFR-04: satu baca per request
    expect(calls.batchWrite).toHaveLength(1);

    expect(store.Order.map((o) => o.id_order)).toEqual([lain]);
    expect(store.Detail_Order.filter((d) => d.id_order === id)).toHaveLength(0);
    expect(store.Detail_Order.filter((d) => d.id_order === lain)).toHaveLength(2);
    expect(store.Fee_Staf.map((f) => f.id_fee)).toEqual(['FEE-LAIN-01']);
  });

  it('order Selesai ditolak 400 dan tidak ada yang terhapus (batalkan Selesai dulu)', async () => {
    await call('PATCH', `orders/${id}`, {
      as: 'owner',
      body: {
        items: [
          { id_detail: `${id}-01`, id_teknisi: 'USR-02', status_kerja: 'Sudah' },
          { id_detail: `${id}-02`, id_teknisi: 'USR-03', status_kerja: 'Sudah' },
        ],
      },
    });
    expect((await call('PATCH', `orders/${id}`, { as: 'owner', body: { status: 'Selesai' } })).status).toBe(200);
    calls.batchWrite = [];

    const r = await call('DELETE', `orders/${id}`, { as: 'owner' });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Batalkan status Selesai/);
    expect(calls.batchWrite).toHaveLength(0);
    expect(store.Order).toHaveLength(1);
    expect(store.Detail_Order).toHaveLength(2);
    expect(store.Fee_Staf.length).toBeGreaterThan(0);
  });

  it('staf 403, tanpa sesi 401, order tidak ada 404', async () => {
    expect((await call('DELETE', `orders/${id}`)).status).toBe(403);
    expect((await call('DELETE', `orders/${id}`, { as: 'staf2' })).status).toBe(403);
    expect((await call('DELETE', `orders/${id}`, { as: null })).status).toBe(401);
    expect((await call('DELETE', 'orders/PTL-000000-999', { as: 'owner' })).status).toBe(404);
    expect(store.Order).toHaveLength(1); // tidak ada yang terhapus
  });

  it('nomor nota berikutnya tidak bentrok dengan order lain yang masih ada', async () => {
    // 001 dan 002 ada; hapus 001 → order baru memakai 003 (max+1), bukan 001.
    const kedua = (await call('POST', 'orders', { body: orderBody({ id_pelanggan: 'PLG-0002' }) })).body.id_order;
    expect(kedua).not.toBe(id);
    await call('DELETE', `orders/${id}`, { as: 'owner' });
    const baru = (await call('POST', 'orders', { body: orderBody() })).body.id_order;
    expect([id, kedua]).not.toContain(baru);
    expect(store.Order.map((o) => o.id_order).sort()).toEqual([kedua, baru].sort());
  });
});
