// Uji Tahap 7: upload & tampil foto (R2 di-mock dengan Map).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

const store = { Pengguna: [], Order: [], Detail_Order: [] };
const withRow = (r, i) => {
  const o = { ...r };
  Object.defineProperty(o, '_row', { value: i + 2, enumerable: false });
  return o;
};
vi.mock('../server/sheets.js', () => ({
  batchGet: vi.fn(async (_e, names) => Object.fromEntries(names.map((n) => [n, (store[n] || []).map(withRow)]))),
  appendRows: vi.fn(),
  batchWrite: vi.fn(),
  batchUpdate: vi.fn(async (_e, data) => {
    for (const d of data) Object.assign(store[d.sheet][d.row - 2], d.values);
  }),
}));

const { onRequest } = await import('../functions/api/[[path]].js');
const { hashPassword, signSession } = await import('../server/auth.js');

const bucket = new Map();
const env = {
  SESSION_SECRET: 'rahasia-sesi-uji-panjang-sekali',
  FOTO: {
    put: vi.fn(async (k, v, o) => bucket.set(k, { v, o })),
    get: vi.fn(async (k) => {
      const e = bucket.get(k);
      return e ? { body: e.v, httpMetadata: e.o.httpMetadata } : null;
    }),
  },
};
const cookies = {};
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const ID = 'PTL-261119-001';

const form = (bytes, type = 'image/jpeg') => {
  const fd = new FormData();
  fd.append('file', new File([bytes], 'x.jpg', { type }));
  return fd;
};
async function upload(query, body, as = 'staf') {
  const headers = as ? { Cookie: cookies[as] } : {};
  const res = await onRequest({
    request: new Request(`https://patula.test/api/upload?${query}`, { method: 'POST', headers, body }),
    env,
  });
  return { status: res.status, body: await res.json() };
}
const getFoto = (key, as = 'staf') =>
  onRequest({
    request: new Request(`https://patula.test/api/foto/${key}`, { headers: as ? { Cookie: cookies[as] } : {} }),
    env,
  });

beforeAll(async () => {
  const h = await hashPassword('rahasia123');
  store.Pengguna = [
    { id_pengguna: 'USR-01', nama: 'Owner', username: 'owner', password_hash: h, peran: 'owner', aktif: true },
    { id_pengguna: 'USR-02', nama: 'Dimas', username: 'staf', password_hash: h, peran: 'staf', aktif: true },
  ];
  for (const u of store.Pengguna) cookies[u.username] = `patula_session=${await signSession(u, env.SESSION_SECRET)}`;
});

beforeEach(() => {
  bucket.clear();
  store.Order = [
    { id_order: ID, status: 'Proses' },
    { id_order: 'PTL-261119-002', status: 'Selesai' },
  ];
  store.Detail_Order = [
    { id_detail: `${ID}-01`, id_order: ID, foto_key: '' },
    { id_detail: 'PTL-261119-002-01', id_order: 'PTL-261119-002', foto_key: '' },
  ];
});

describe('POST /api/upload', () => {
  it('menyimpan ke R2 dengan kunci orders/{order}/{detail}.jpg dan mengisi foto_key', async () => {
    const r = await upload(`order=${ID}&detail=${ID}-01`, form(JPEG));
    expect(r).toEqual({ status: 200, body: { foto_key: `orders/${ID}/${ID}-01.jpg`, id_detail: `${ID}-01` } });
    expect(bucket.get(`orders/${ID}/${ID}-01.jpg`).o.httpMetadata.contentType).toBe('image/jpeg');
    expect(store.Detail_Order[0].foto_key).toBe(`orders/${ID}/${ID}-01.jpg`);
  });

  it('BR-15: foto per barang disimpan di treatment pertama barang itu', async () => {
    store.Detail_Order = [
      { id_detail: `${ID}-01`, id_order: ID, id_barang: `${ID}-B1`, foto_key: '' },
      { id_detail: `${ID}-02`, id_order: ID, id_barang: `${ID}-B1`, foto_key: '' },
      { id_detail: `${ID}-03`, id_order: ID, id_barang: `${ID}-B2`, foto_key: '' },
    ];
    const r = await upload(`order=${ID}&detail=${ID}-02`, form(JPEG)); // diunggah lewat treatment ke-2
    expect(r).toEqual({ status: 200, body: { foto_key: `orders/${ID}/${ID}-01.jpg`, id_detail: `${ID}-01` } });
    expect(store.Detail_Order.map((d) => d.foto_key)).toEqual([`orders/${ID}/${ID}-01.jpg`, '', '']);
  });

  it('tanpa login → 401', async () => {
    expect((await upload(`order=${ID}&detail=${ID}-01`, form(JPEG), null)).status).toBe(401);
  });

  it('detail bukan milik order → 400', async () => {
    const r = await upload(`order=${ID}&detail=PTL-261119-002-01`, form(JPEG));
    expect(r.status).toBe(400);
    expect(bucket.size).toBe(0);
  });

  it('menolak > 1 MB, bukan gambar, dan tipe tidak didukung', async () => {
    const big = new Uint8Array(1024 * 1024 + 1);
    big.set(JPEG);
    expect((await upload(`order=${ID}&detail=${ID}-01`, form(big))).status).toBe(400);
    expect((await upload(`order=${ID}&detail=${ID}-01`, form(new TextEncoder().encode('bukan gambar')))).status).toBe(400);
    expect((await upload(`order=${ID}&detail=${ID}-01`, form(JPEG, 'image/gif'))).status).toBe(400);
    expect((await upload(`order=${ID}&detail=${ID}-01`, new FormData())).status).toBe(400);
    expect(bucket.size).toBe(0);
  });

  it('staf tidak bisa mengubah foto order Selesai, owner bisa', async () => {
    expect((await upload('order=PTL-261119-002&detail=PTL-261119-002-01', form(JPEG))).status).toBe(403);
    expect((await upload('order=PTL-261119-002&detail=PTL-261119-002-01', form(JPEG), 'owner')).status).toBe(200);
  });
});

describe('GET /api/foto/:key', () => {
  it('login wajib; balasan biner dengan Content-Type dan Cache-Control private', async () => {
    await upload(`order=${ID}&detail=${ID}-01`, form(JPEG));
    const key = `orders/${ID}/${ID}-01.jpg`;
    expect((await getFoto(key, null)).status).toBe(401);
    const res = await getFoto(key);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/jpeg');
    expect(res.headers.get('Cache-Control')).toMatch(/^private/);
  });

  it('404 untuk foto tidak ada atau kunci di luar pola', async () => {
    expect((await getFoto(`orders/${ID}/tidak-ada.jpg`)).status).toBe(404);
    expect((await getFoto('..%2Fsecret.jpg')).status).toBe(404);
    expect((await getFoto('lain/x.jpg')).status).toBe(404);
  });
});
