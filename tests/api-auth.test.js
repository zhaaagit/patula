// Uji router Tahap 4 (login, sesi, hak akses, kelola pengguna) dengan sheets.js di-mock.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

const store = { Pengguna: [] };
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
const { hashPassword } = await import('../server/auth.js');

const env = { SESSION_SECRET: 'rahasia-sesi-uji-panjang-sekali' };
let hashes;

async function call(method, path, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const request = new Request(`https://patula.test/api/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const res = await onRequest({ request, env });
  return { status: res.status, body: await res.json(), setCookie: res.headers.get('Set-Cookie') };
}

async function loginAs(username, password = 'rahasia123') {
  const r = await call('POST', 'login', { body: { username, password } });
  expect(r.status).toBe(200);
  return r.setCookie.split(';')[0];
}

beforeAll(async () => {
  const h = await hashPassword('rahasia123');
  hashes = h;
});

beforeEach(() => {
  calls.batchGet = 0;
  calls.append = [];
  calls.update = [];
  const base = { no_hp: '', password_hash: hashes };
  store.Pengguna = [
    { ...base, id_pengguna: 'USR-01', nama: 'Owner', username: 'owner', peran: 'owner', aktif: true },
    { ...base, id_pengguna: 'USR-02', nama: 'Staf 1', username: 'staf1', peran: 'staf', aktif: true },
    { ...base, id_pengguna: 'USR-03', nama: 'Staf 2', username: 'staf2', peran: 'staf', aktif: false },
  ];
});

describe('POST /api/login', () => {
  it('owner & staf berhasil, cookie sesi sesuai F-01', async () => {
    const r = await call('POST', 'login', { body: { username: 'Owner ', password: 'rahasia123' } });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id_pengguna: 'USR-01', nama: 'Owner', peran: 'owner' });
    expect(r.setCookie).toMatch(/^patula_session=[^;]+\.[^;]+; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=604800$/);
    const s = await call('POST', 'login', { body: { username: 'staf1', password: 'rahasia123' } });
    expect(s.body.peran).toBe('staf');
  });

  it('password salah, username tidak ada, dan pengguna nonaktif → pesan yang sama', async () => {
    for (const body of [
      { username: 'owner', password: 'salah12345' },
      { username: 'tidakada', password: 'rahasia123' },
      { username: 'staf2', password: 'rahasia123' },
    ]) {
      const r = await call('POST', 'login', { body });
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ error: 'Username atau password salah' });
      expect(r.setCookie).toBeNull();
    }
  });

  it('kosong / bukan JSON → 400', async () => {
    expect((await call('POST', 'login', { body: { username: 'owner' } })).status).toBe(400);
    expect((await call('POST', 'login', { body: 'bukan json' })).status).toBe(400);
  });
});

describe('sesi & hak akses', () => {
  it('tanpa cookie / cookie palsu → 401 tanpa membaca sheet', async () => {
    expect((await call('GET', 'me')).status).toBe(401);
    expect((await call('GET', 'users')).status).toBe(401);
    expect((await call('GET', 'me', { cookie: 'patula_session=palsu.token' })).status).toBe(401);
    expect(calls.batchGet).toBe(0);
  });

  it('GET /api/me memakai 1 batchGet dan tidak mengirim password_hash', async () => {
    const cookie = await loginAs('staf1');
    calls.batchGet = 0;
    const r = await call('GET', 'me', { cookie });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id_pengguna: 'USR-02', nama: 'Staf 1', username: 'staf1', peran: 'staf', no_hp: '' });
    expect(calls.batchGet).toBe(1);
  });

  it('pengguna dinonaktifkan setelah login → cookie lama ditolak (401)', async () => {
    const cookie = await loginAs('staf1');
    store.Pengguna[1].aktif = false;
    expect((await call('GET', 'me', { cookie })).status).toBe(401);
  });

  it('staf membuka /api/users → 403', async () => {
    const cookie = await loginAs('staf1');
    expect((await call('GET', 'users', { cookie })).status).toBe(403);
    expect((await call('POST', 'users', { cookie, body: {} })).status).toBe(403);
    expect((await call('PATCH', 'users/USR-02', { cookie, body: { peran: 'owner' } })).status).toBe(403);
    expect(calls.update).toHaveLength(0);
  });

  it('logout menghapus cookie', async () => {
    const cookie = await loginAs('owner');
    const r = await call('POST', 'logout', { cookie });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
    expect(r.setCookie).toContain('Max-Age=0');
  });
});

describe('/api/users (owner)', () => {
  let cookie;
  beforeEach(async () => {
    cookie = await loginAs('owner');
  });

  it('GET tidak pernah mengirim password_hash', async () => {
    const r = await call('GET', 'users', { cookie });
    expect(r.status).toBe(200);
    expect(r.body.users).toHaveLength(3);
    expect(JSON.stringify(r.body)).not.toContain('password_hash');
    expect(JSON.stringify(r.body)).not.toContain('pbkdf2');
    expect(r.body.users[2]).toMatchObject({ id_pengguna: 'USR-03', aktif: false });
  });

  it('POST menambah pengguna USR-04 dengan hash & no. HP ternormalisasi, lalu bisa login', async () => {
    const r = await call('POST', 'users', {
      cookie,
      body: { nama: 'Andi', username: 'Andi', password: 'awal12345', peran: 'staf', no_hp: '0812-3450-0004' },
    });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      id_pengguna: 'USR-04', nama: 'Andi', username: 'andi', peran: 'staf', no_hp: '6281234500004', aktif: true,
    });
    expect(calls.append[0].rows[0].password_hash).toMatch(/^pbkdf2\$100000\$/);
    await loginAs('andi', 'awal12345');
  });

  it('POST: username dobel → 409; validasi → 400', async () => {
    const ok = { nama: 'X', username: 'xx_1', password: 'awal12345', peran: 'staf' };
    expect((await call('POST', 'users', { cookie, body: { ...ok, username: 'STAF1' } })).status).toBe(409);
    for (const bad of [
      { nama: '' },
      { username: 'ab' },
      { username: 'Andi Saputra' },
      { password: 'pendek' },
      { peran: 'kurir' },
      { no_hp: '123' },
    ]) {
      expect((await call('POST', 'users', { cookie, body: { ...ok, ...bad } })).status).toBe(400);
    }
    expect(calls.append).toHaveLength(0);
  });

  it('PATCH nonaktifkan staf, reset password, ubah nama', async () => {
    let r = await call('PATCH', 'users/USR-02', { cookie, body: { aktif: false } });
    expect(r.status).toBe(200);
    expect(r.body.aktif).toBe(false);
    expect((await call('POST', 'login', { body: { username: 'staf1', password: 'rahasia123' } })).status).toBe(401);

    r = await call('PATCH', 'users/USR-03', { cookie, body: { password: 'passwordBaru1', aktif: true, nama: 'Sari' } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nama: 'Sari', aktif: true });
    expect(JSON.stringify(r.body)).not.toContain('pbkdf2');
    await loginAs('staf2', 'passwordBaru1');
  });

  it('PATCH yang membuat tidak ada owner aktif → 400', async () => {
    for (const body of [{ aktif: false }, { peran: 'staf' }]) {
      const r = await call('PATCH', 'users/USR-01', { cookie, body });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: 'Minimal harus ada satu owner aktif' });
    }
    expect(calls.update).toHaveLength(0);
  });

  it('PATCH: boleh menonaktifkan owner jika masih ada owner aktif lain', async () => {
    store.Pengguna[1].peran = 'owner';
    expect((await call('PATCH', 'users/USR-01', { cookie, body: { aktif: false } })).status).toBe(200);
  });

  it('PATCH: id tidak ada → 404, body kosong → 400', async () => {
    expect((await call('PATCH', 'users/USR-99', { cookie, body: { nama: 'x' } })).status).toBe(404);
    expect((await call('PATCH', 'users/USR-02', { cookie, body: {} })).status).toBe(400);
    expect((await call('PATCH', 'users/USR-02', { cookie, body: { aktif: 'ya' } })).status).toBe(400);
  });
});
