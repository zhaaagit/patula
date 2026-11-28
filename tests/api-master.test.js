// Uji router Tahap 5 (layanan & pelanggan) dengan sheets.js di-mock.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

const store = { Pengguna: [], Layanan: [], Pelanggan: [] };
const calls = { batchGet: 0, append: [], update: [] };

vi.mock('../server/sheets.js', () => ({
  batchGet: vi.fn(async (_env, names) => {
    calls.batchGet++;
    const out = {};
    for (const n of names) {
      out[n] = (store[n] || []).map((r, i) => {
        const o = { ...r };
        Object.defineProperty(o, '_row', { value: i + 2, enumerable: false });
        return o;
      });
    }
    return out;
  }),
  appendRows: vi.fn(async (_env, sheet, rows) => {
    calls.append.push({ sheet, rows });
    store[sheet].push(...rows);
  }),
  batchUpdate: vi.fn(async (_env, data) => {
    calls.update.push(...data);
    for (const d of data) Object.assign(store[d.sheet][d.row - 2], d.values);
  }),
}));

const { onRequest } = await import('../functions/api/[[path]].js');
const { hashPassword, signSession } = await import('../server/auth.js');

const env = { SESSION_SECRET: 'rahasia-sesi-uji-panjang-sekali' };
let ownerCookie;
let stafCookie;

async function call(method, path, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const request = new Request(`https://patula.test/api/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await onRequest({ request, env });
  return { status: res.status, body: await res.json() };
}

beforeAll(async () => {
  const h = await hashPassword('rahasia123');
  store.Pengguna = [
    { id_pengguna: 'USR-01', nama: 'Owner', username: 'owner', password_hash: h, peran: 'owner', no_hp: '', aktif: true },
    { id_pengguna: 'USR-02', nama: 'Staf 1', username: 'staf1', password_hash: h, peran: 'staf', no_hp: '', aktif: true },
  ];
  // Cookie dibuat langsung (tanpa login) agar tes tidak menjalankan PBKDF2 berulang.
  ownerCookie = `patula_session=${await signSession(store.Pengguna[0], env.SESSION_SECRET)}`;
  stafCookie = `patula_session=${await signSession(store.Pengguna[1], env.SESSION_SECRET)}`;
});

beforeEach(() => {
  calls.batchGet = 0;
  calls.append = [];
  calls.update = [];
  store.Layanan = [
    { id_layanan: 'LAY-002', nama_layanan: 'Fast Clean White', harga: 25000, fee_teknisi: 7500, aktif: true },
    { id_layanan: 'LAY-001', nama_layanan: 'Fast Clean', harga: 20000, fee_teknisi: 6000, aktif: true },
    { id_layanan: 'LAY-003', nama_layanan: 'Repaint Lama', harga: 50000, fee_teknisi: 15000, aktif: false },
  ];
  store.Pelanggan = [
    { id_pelanggan: 'PLG-0001', nama: 'Budi Santoso', no_hp: '6281211110001', alamat: '', dibuat_pada: '2026-11-19T10:00:00+07:00' },
    { id_pelanggan: 'PLG-0002', nama: 'Sari', no_hp: '6285700002222', alamat: 'Jl. Kaliurang', dibuat_pada: '2026-11-20T09:00:00+07:00' },
  ];
});

describe('GET /api/services', () => {
  it('tanpa sesi → 401', async () => {
    expect((await call('GET', 'services')).status).toBe(401);
  });

  it('hanya layanan aktif, urut id, 1 batchGet', async () => {
    const r = await call('GET', 'services', { cookie: stafCookie });
    expect(r.status).toBe(200);
    expect(r.body.services.map((s) => s.id_layanan)).toEqual(['LAY-001', 'LAY-002']);
    expect(r.body.services[0]).toEqual({ id_layanan: 'LAY-001', nama_layanan: 'Fast Clean', harga: 20000, fee_teknisi: 6000, aktif: true });
    expect(calls.batchGet).toBe(1);
  });

  it('owner ?all=1 menyertakan nonaktif; staf ?all=1 tetap aktif saja', async () => {
    const o = await call('GET', 'services?all=1', { cookie: ownerCookie });
    expect(o.body.services.map((s) => s.id_layanan)).toEqual(['LAY-001', 'LAY-002', 'LAY-003']);
    const s = await call('GET', 'services?all=1', { cookie: stafCookie });
    expect(s.body.services).toHaveLength(2);
  });
});

describe('POST /api/services', () => {
  it('staf → 403 dan tidak menulis', async () => {
    const r = await call('POST', 'services', { cookie: stafCookie, body: { nama_layanan: 'X', harga: 10000 } });
    expect(r.status).toBe(403);
    expect(calls.append).toHaveLength(0);
  });

  it('fee kosong → feeDefault (30%, dibulatkan ratusan); id berikutnya', async () => {
    const r = await call('POST', 'services', { cookie: ownerCookie, body: { nama_layanan: ' Deep Clean Kids ', harga: 25500 } });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id_layanan: 'LAY-004', nama_layanan: 'Deep Clean Kids', harga: 25500, fee_teknisi: 7700, aktif: true });
    expect(calls.append).toEqual([{ sheet: 'Layanan', rows: [expect.objectContaining({ id_layanan: 'LAY-004' })] }]);
  });

  it('fee boleh diisi manual (termasuk 0) dan aktif=false', async () => {
    const r = await call('POST', 'services', { cookie: ownerCookie, body: { nama_layanan: 'Promo', harga: 10000, fee_teknisi: 0, aktif: false } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ fee_teknisi: 0, aktif: false });
  });

  it.each([
    [{ harga: 10000 }, 'Nama layanan wajib diisi'],
    [{ nama_layanan: '  ', harga: 10000 }, 'Nama layanan wajib diisi'],
    [{ nama_layanan: 'X' }, 'Harga harus bilangan bulat lebih dari 0'],
    [{ nama_layanan: 'X', harga: 0 }, 'Harga harus bilangan bulat lebih dari 0'],
    [{ nama_layanan: 'X', harga: '25000' }, 'Harga harus bilangan bulat lebih dari 0'],
    [{ nama_layanan: 'X', harga: 2500.5 }, 'Harga harus bilangan bulat lebih dari 0'],
    [{ nama_layanan: 'X', harga: 10000, fee_teknisi: -1 }, 'Fee teknisi harus bilangan bulat ≥ 0'],
    [{ nama_layanan: 'X', harga: 10000, aktif: 'ya' }, 'Nilai aktif harus true atau false'],
  ])('validasi %j → 400', async (body, error) => {
    const r = await call('POST', 'services', { cookie: ownerCookie, body });
    expect(r).toEqual({ status: 400, body: { error } });
    expect(calls.append).toHaveLength(0);
  });
});

describe('aturan nama unik & fee ≤ harga (POST)', () => {
  it.each(['Fast Clean', ' fast   CLEAN ', 'Repaint Lama'])('nama "%s" sudah ada (termasuk nonaktif) → 409', async (nama_layanan) => {
    const r = await call('POST', 'services', { cookie: ownerCookie, body: { nama_layanan, harga: 10000 } });
    expect(r).toEqual({ status: 409, body: { error: 'Nama layanan sudah dipakai' } });
    expect(calls.append).toHaveLength(0);
  });

  it('fee > harga → 400; fee = harga → 201', async () => {
    const a = await call('POST', 'services', { cookie: ownerCookie, body: { nama_layanan: 'Baru', harga: 10000, fee_teknisi: 10001 } });
    expect(a).toEqual({ status: 400, body: { error: 'Fee teknisi tidak boleh melebihi harga' } });
    const b = await call('POST', 'services', { cookie: ownerCookie, body: { nama_layanan: 'Baru', harga: 10000, fee_teknisi: 10000 } });
    expect(b.status).toBe(201);
  });
});

describe('aturan nama unik & fee ≤ harga (PATCH)', () => {
  it('ganti nama ke nama layanan lain → 409; ke nama sendiri/beda kapitalisasi → 200', async () => {
    const a = await call('PATCH', 'services/LAY-001', { cookie: ownerCookie, body: { nama_layanan: 'fast clean white' } });
    expect(a).toEqual({ status: 409, body: { error: 'Nama layanan sudah dipakai' } });
    const b = await call('PATCH', 'services/LAY-001', { cookie: ownerCookie, body: { nama_layanan: 'FAST CLEAN' } });
    expect(b.status).toBe(200);
  });

  it('harga diturunkan di bawah fee lama → 400; bersama fee baru yang valid → 200', async () => {
    const a = await call('PATCH', 'services/LAY-001', { cookie: ownerCookie, body: { harga: 5000 } });
    expect(a).toEqual({ status: 400, body: { error: 'Fee teknisi tidak boleh melebihi harga' } });
    const b = await call('PATCH', 'services/LAY-001', { cookie: ownerCookie, body: { harga: 5000, fee_teknisi: 1500 } });
    expect(b.status).toBe(200);
  });

  it('fee > harga lama → 400', async () => {
    const r = await call('PATCH', 'services/LAY-001', { cookie: ownerCookie, body: { fee_teknisi: 20001 } });
    expect(r.status).toBe(400);
    expect(calls.update).toHaveLength(0);
  });

  it('edit lain (aktif) tidak diblokir oleh data lama yang fee > harga', async () => {
    store.Layanan[0].fee_teknisi = 99999;
    const r = await call('PATCH', 'services/LAY-002', { cookie: ownerCookie, body: { aktif: false } });
    expect(r.status).toBe(200);
  });
});

describe('PATCH /api/services/:id', () => {
  it('staf → 403', async () => {
    const r = await call('PATCH', 'services/LAY-001', { cookie: stafCookie, body: { harga: 1 } });
    expect(r.status).toBe(403);
    expect(calls.update).toHaveLength(0);
  });

  it('ubah harga tidak mengubah fee; hanya kolom yang dikirim ditulis', async () => {
    const r = await call('PATCH', 'services/LAY-001', { cookie: ownerCookie, body: { harga: 27000 } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id_layanan: 'LAY-001', harga: 27000, fee_teknisi: 6000 });
    expect(calls.update).toEqual([{ sheet: 'Layanan', row: 3, values: { harga: 27000 } }]);
  });

  it('nonaktifkan dengan aktif=false (tidak dihapus)', async () => {
    const r = await call('PATCH', 'services/LAY-002', { cookie: ownerCookie, body: { aktif: false } });
    expect(r.body.aktif).toBe(false);
    expect(store.Layanan).toHaveLength(3);
    const list = await call('GET', 'services', { cookie: stafCookie });
    expect(list.body.services.map((s) => s.id_layanan)).toEqual(['LAY-001']);
  });

  it('404, body kosong 400, nilai salah 400', async () => {
    expect((await call('PATCH', 'services/LAY-999', { cookie: ownerCookie, body: { harga: 1000 } })).status).toBe(404);
    expect((await call('PATCH', 'services/LAY-001', { cookie: ownerCookie, body: {} })).status).toBe(400);
    expect((await call('PATCH', 'services/LAY-001', { cookie: ownerCookie, body: { fee_teknisi: 1.5 } })).status).toBe(400);
    expect(calls.update).toHaveLength(0);
  });
});

describe('GET /api/customers', () => {
  it('tanpa sesi → 401', async () => {
    expect((await call('GET', 'customers?q=bu')).status).toBe(401);
  });

  it('q < 2 karakter → 400', async () => {
    const r = await call('GET', 'customers?q=%20b%20', { cookie: stafCookie });
    expect(r).toEqual({ status: 400, body: { error: 'Kata kunci minimal 2 karakter' } });
    expect((await call('GET', 'customers', { cookie: stafCookie })).status).toBe(400);
  });

  it('cari nama tanpa beda huruf besar/kecil', async () => {
    const r = await call('GET', 'customers?q=BUDI', { cookie: stafCookie });
    expect(r.body.customers.map((c) => c.id_pelanggan)).toEqual(['PLG-0001']);
  });

  it.each(['0812-1111', '%2B62812111', '6281211110001', '81211110001', '1111'])('cari no. HP "%s"', async (q) => {
    const r = await call('GET', `customers?q=${q}`, { cookie: stafCookie });
    expect(r.body.customers.map((c) => c.id_pelanggan)).toEqual(['PLG-0001']);
  });

  it('maks 20 hasil', async () => {
    for (let i = 3; i <= 30; i++) {
      store.Pelanggan.push({ id_pelanggan: `PLG-${String(i).padStart(4, '0')}`, nama: `Andi ${i}`, no_hp: `62812000000${i}`, alamat: '', dibuat_pada: '' });
    }
    const r = await call('GET', 'customers?q=andi', { cookie: stafCookie });
    expect(r.body.customers).toHaveLength(20);
  });
});

describe('POST /api/customers', () => {
  it('staf boleh menambah; no. HP dinormalisasi; id & dibuat_pada terisi', async () => {
    const r = await call('POST', 'customers', { cookie: stafCookie, body: { nama: ' Rina ', no_hp: '0813-2222-3333', alamat: ' Jl. Magelang ' } });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id_pelanggan: 'PLG-0003', nama: 'Rina', no_hp: '6281322223333', alamat: 'Jl. Magelang' });
    expect(r.body.dibuat_pada).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/);
    expect(calls.append).toHaveLength(1);
  });

  it('alamat opsional', async () => {
    const r = await call('POST', 'customers', { cookie: stafCookie, body: { nama: 'Rina', no_hp: '81322223333' } });
    expect(r.status).toBe(201);
    expect(r.body.alamat).toBe('');
  });

  it.each(['081211110001', '+6281211110001', '+62 812-1111-0001', '81211110001'])(
    '%s dianggap orang yang sama dengan 6281211110001 → 409 + existing',
    async (no_hp) => {
      const r = await call('POST', 'customers', { cookie: stafCookie, body: { nama: 'Budi Lagi', no_hp } });
      expect(r.status).toBe(409);
      expect(r.body).toEqual({
        error: 'No. HP sudah terdaftar',
        existing: { id_pelanggan: 'PLG-0001', nama: 'Budi Santoso', no_hp: '6281211110001', alamat: '', dibuat_pada: '2026-11-19T10:00:00+07:00' },
      });
      expect(calls.append).toHaveLength(0);
    },
  );

  it.each([
    [{ no_hp: '081322223333' }, 'Nama wajib diisi'],
    [{ nama: 'Rina' }, 'No. HP tidak valid'],
    [{ nama: 'Rina', no_hp: '12345' }, 'No. HP tidak valid'],
    [{ nama: 'Rina', no_hp: '081322223333', alamat: 5 }, 'Alamat harus berupa teks'],
  ])('validasi %j → 400', async (body, error) => {
    const r = await call('POST', 'customers', { cookie: stafCookie, body });
    expect(r).toEqual({ status: 400, body: { error } });
  });
});
