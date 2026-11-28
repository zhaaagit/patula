import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import {
  SCHEMA, batchGet, appendRows, batchUpdate, batchWrite, getAccessToken, ensureSheets, _clearTokenCache,
} from '../server/sheets.js';

let env;

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const b64 = btoa(String.fromCharCode(...der));
  // Disimpan dengan "\n" literal seperti di secret Cloudflare.
  const pem = `-----BEGIN PRIVATE KEY-----\\n${b64.match(/.{1,64}/g).join('\\n')}\\n-----END PRIVATE KEY-----\\n`;
  env = { GOOGLE_SA_EMAIL: 'sa@test.iam.gserviceaccount.com', GOOGLE_SA_PRIVATE_KEY: pem, SHEET_ID: 'SHEET123' };
});

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** fetch tiruan: token selalu sukses, request Sheets dijawab oleh `handler`. */
function mockFetch(handler) {
  const calls = [];
  const fn = vi.fn(async (url, init = {}) => {
    url = String(url);
    if (url.startsWith('https://oauth2.googleapis.com/')) {
      calls.push({ kind: 'token', url, init });
      return json({ access_token: 'tok-1', expires_in: 3600 });
    }
    const call = { kind: 'sheets', url, init, body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(call);
    return handler(call);
  });
  vi.stubGlobal('fetch', fn);
  return { calls, sheetsCalls: () => calls.filter((c) => c.kind === 'sheets') };
}

beforeEach(() => _clearTokenCache());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('getAccessToken', () => {
  it('mengirim JWT RS256 dan menyimpan token di cache', async () => {
    const { calls } = mockFetch(() => json({}));
    expect(await getAccessToken(env)).toBe('tok-1');
    expect(await getAccessToken(env)).toBe('tok-1');
    const tokenCalls = calls.filter((c) => c.kind === 'token');
    expect(tokenCalls).toHaveLength(1);
    const assertion = new URLSearchParams(tokenCalls[0].init.body.toString()).get('assertion');
    const [h, p] = assertion.split('.').slice(0, 2).map((s) => JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/')) || '{}'));
    expect(h).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(p.iss).toBe(env.GOOGLE_SA_EMAIL);
    expect(p.scope).toBe('https://www.googleapis.com/auth/spreadsheets');
    expect(p.exp - p.iat).toBe(3600);
  });
});

describe('batchGet', () => {
  it('satu request untuk beberapa sheet, baris jadi objek berdasarkan header', async () => {
    const { sheetsCalls } = mockFetch(() =>
      json({
        valueRanges: [
          {
            values: [
              ['id_layanan', 'nama_layanan', 'harga', 'fee_teknisi', 'aktif'],
              ['LAY-001', 'Fast Clean', 20000, 6000, true],
              [],
              ['LAY-002', 'Fast Clean White', '25000', 7500, 'FALSE'],
            ],
          },
          {
            values: [
              ['id_pengguna', 'nama', 'username', 'password_hash', 'peran', 'no_hp', 'aktif'],
              ['USR-01', 'Owner', 'owner', 'pbkdf2$…', 'owner', 6281234567890], // no. HP terbaca angka
            ],
          },
        ],
      }),
    );
    const data = await batchGet(env, ['Layanan', 'Pengguna']);
    expect(sheetsCalls()).toHaveLength(1);
    const url = new URL(sheetsCalls()[0].url);
    expect(url.pathname).toBe('/v4/spreadsheets/SHEET123/values:batchGet');
    expect(url.searchParams.getAll('ranges')).toEqual(["'Layanan'", "'Pengguna'"]);
    expect(sheetsCalls()[0].init.headers.Authorization).toBe('Bearer tok-1');

    expect(data.Layanan).toEqual([
      { id_layanan: 'LAY-001', nama_layanan: 'Fast Clean', harga: 20000, fee_teknisi: 6000, aktif: true },
      { id_layanan: 'LAY-002', nama_layanan: 'Fast Clean White', harga: 25000, fee_teknisi: 7500, aktif: false },
    ]);
    expect(data.Layanan.map((r) => r._row)).toEqual([2, 4]);
    expect(JSON.stringify(data.Layanan[0])).not.toContain('_row');

    const [u] = data.Pengguna;
    expect(u.no_hp).toBe('6281234567890');
    expect(u.aktif).toBeNull(); // sel kosong
  });

  it('sheet kosong (tanpa baris data) menjadi array kosong', async () => {
    mockFetch(() => json({ valueRanges: [{ values: [SCHEMA.Order] }, {}] }));
    expect(await batchGet(env, ['Order', 'Fee_Staf'])).toEqual({ Order: [], Fee_Staf: [] });
  });
});

describe('retry', () => {
  it('429/5xx dicoba ulang dengan jeda 1 s, 2 s, 4 s lalu berhasil', async () => {
    let n = 0;
    const { sheetsCalls } = mockFetch(() => {
      n++;
      if (n === 1) return json({ error: { message: 'Quota' } }, 429);
      if (n <= 3) return json({ error: { message: 'Backend' } }, 503);
      return json({ valueRanges: [{ values: [['id_fee']] }] });
    });
    await getAccessToken(env); // tanda tangan RSA tidak bisa dipercepat fake timer
    vi.useFakeTimers();
    const p = batchGet(env, ['Fee_Staf']);
    await vi.advanceTimersByTimeAsync(999);
    expect(sheetsCalls()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sheetsCalls()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(sheetsCalls()).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(4000);
    await expect(p).resolves.toEqual({ Fee_Staf: [] });
    expect(sheetsCalls()).toHaveLength(4);
  });

  it('berhenti setelah 3× coba ulang', async () => {
    const { sheetsCalls } = mockFetch(() => json({ error: { message: 'Quota exceeded' } }, 429));
    await getAccessToken(env);
    vi.useFakeTimers();
    const p = batchGet(env, ['Layanan']);
    const check = expect(p).rejects.toThrow(/429: Quota exceeded \(gagal setelah 3× coba ulang\)/);
    await vi.advanceTimersByTimeAsync(7000);
    await check;
    expect(sheetsCalls()).toHaveLength(4);
  });

  it('error 4xx lain langsung dilempar dengan pesan jelas', async () => {
    const { sheetsCalls } = mockFetch(() => json({ error: { message: 'Unable to parse range: Xyz' } }, 400));
    await expect(batchGet(env, ['Xyz'])).rejects.toThrow('Sheets batchGet 400: Unable to parse range: Xyz');
    expect(sheetsCalls()).toHaveLength(1);
  });
});

describe('tulis', () => {
  it('appendRows mengurutkan kolom sesuai header', async () => {
    const { sheetsCalls } = mockFetch(() => json({}));
    await appendRows(env, 'Layanan', [{ aktif: true, harga: 5000, id_layanan: 'LAY-040', nama_layanan: 'Tambahan 5', fee_teknisi: 1500 }]);
    const [c] = sheetsCalls();
    expect(decodeURIComponent(c.url)).toContain("/values/'Layanan'!A1:append?valueInputOption=RAW");
    expect(c.body.values).toEqual([['LAY-040', 'Tambahan 5', 5000, 1500, true]]);
  });

  it('menolak kolom yang tidak ada di PRD §10', async () => {
    mockFetch(() => json({}));
    await expect(appendRows(env, 'Layanan', [{ id_layanan: 'X', harga_baru: 1 }])).rejects.toThrow(
      'Kolom tidak dikenal di Layanan: harga_baru',
    );
  });

  it('batchUpdate: kolom yang tidak disebut dikirim null (tidak diubah)', async () => {
    const { sheetsCalls } = mockFetch(() => json({}));
    await batchUpdate(env, [{ sheet: 'Order', row: 5, values: { status: 'Selesai', tanggal_selesai: '2026-11-20' } }]);
    const [c] = sheetsCalls();
    expect(c.body.data[0].range).toBe("'Order'!A5");
    const row = c.body.data[0].values[0];
    expect(row).toHaveLength(SCHEMA.Order.length);
    expect(row[SCHEMA.Order.indexOf('status')]).toBe('Selesai');
    expect(row[SCHEMA.Order.indexOf('tanggal_selesai')]).toBe('2026-11-20');
    expect(row.filter((v) => v !== null)).toHaveLength(2);
  });

  it('batchWrite beberapa sheet = 1 request spreadsheets:batchUpdate (setelah sheetId di-cache)', async () => {
    const { sheetsCalls } = mockFetch((c) => {
      if (c.url.includes('fields=sheets')) {
        return json({ sheets: Object.keys(SCHEMA).map((title, i) => ({ properties: { title, sheetId: 100 + i } })) });
      }
      return json({ replies: [] });
    });
    const order = { id_order: 'PTL-261119-003', subtotal: 65000, ongkir: 10000, total: 75000, status: 'Proses' };
    const details = [
      { id_detail: 'PTL-261119-003-01', id_order: 'PTL-261119-003', harga: 25000 },
      { id_detail: 'PTL-261119-003-02', id_order: 'PTL-261119-003', harga: 40000 },
    ];
    await batchWrite(env, {
      append: { Order: [order], Detail_Order: details },
      update: [{ sheet: 'Order', row: 3, values: { id_pengantar: 'USR-02', status: 'Proses' } }],
    });
    // panggilan kedua tidak perlu metadata lagi
    await batchWrite(env, { append: { Order: [order], Detail_Order: details } });

    const writes = sheetsCalls().filter((c) => c.url.endsWith(':batchUpdate'));
    expect(sheetsCalls()).toHaveLength(3); // 1 metadata + 2 tulis
    expect(writes).toHaveLength(2);
    const reqs = writes[0].body.requests;
    // update dipecah per potongan kolom berurutan: id_pengantar (E) dan status (K)
    expect(reqs.filter((r) => r.updateCells).map((r) => r.updateCells.start)).toEqual([
      { sheetId: 103, rowIndex: 2, columnIndex: 4 },
      { sheetId: 103, rowIndex: 2, columnIndex: 10 },
    ]);
    const appends = reqs.filter((r) => r.appendCells).map((r) => r.appendCells);
    expect(appends.map((a) => [a.sheetId, a.rows.length])).toEqual([[103, 1], [104, 2]]);
    const orderCells = appends[0].rows[0].values;
    expect(orderCells[SCHEMA.Order.indexOf('total')]).toEqual({ userEnteredValue: { numberValue: 75000 } });
    expect(orderCells[SCHEMA.Order.indexOf('id_pengantar')]).toEqual({});
  });

  it('batchWrite satu sheet tanpa update memakai values:append', async () => {
    const { sheetsCalls } = mockFetch(() => json({}));
    await batchWrite(env, { append: { Pengeluaran: [{ id_pengeluaran: 'EXP-261119-001', nominal: 15000 }] } });
    expect(sheetsCalls()).toHaveLength(1);
    expect(sheetsCalls()[0].url).toContain(':append');
  });
});

describe('ensureSheets', () => {
  it('membuat sheet yang belum ada dan menulis header kosong', async () => {
    let meta = 0;
    const { sheetsCalls } = mockFetch((c) => {
      if (c.url.includes('fields=sheets')) {
        meta++;
        const titles = meta === 1 ? ['Sheet1', 'Layanan'] : ['Sheet1', ...Object.keys(SCHEMA)];
        return json({ sheets: titles.map((title, i) => ({ properties: { title, sheetId: i } })) });
      }
      if (c.url.includes('values:batchGet')) {
        return json({ valueRanges: Object.keys(SCHEMA).map((n) => (n === 'Layanan' ? { values: [SCHEMA.Layanan] } : {})) });
      }
      return json({});
    });
    const res = await ensureSheets(env);
    expect(res.created).toEqual(['Pengguna', 'Pelanggan', 'Order', 'Detail_Order', 'Fee_Staf', 'Pengeluaran']);
    expect(res.headersWritten).toEqual(['Pengguna', 'Pelanggan', 'Order', 'Detail_Order', 'Fee_Staf', 'Pengeluaran']);
    const headerWrite = sheetsCalls().find((c) => c.url.endsWith('/values:batchUpdate'));
    expect(headerWrite.body.data.find((d) => d.range === "'Order'!A1:M1").values[0]).toEqual(SCHEMA.Order);
  });

  it('kolom baru di akhir (status_kerja): hanya header yang kurang ditulis', async () => {
    const { sheetsCalls } = mockFetch((c) => {
      if (c.url.includes('fields=sheets')) {
        return json({ sheets: Object.keys(SCHEMA).map((title, i) => ({ properties: { title, sheetId: i } })) });
      }
      if (c.url.includes('values:batchGet')) {
        return json({
          valueRanges: Object.keys(SCHEMA).map((n) => ({ values: [n === 'Detail_Order' ? SCHEMA[n].slice(0, -1) : SCHEMA[n]] })),
        });
      }
      return json({});
    });
    const res = await ensureSheets(env);
    expect(res.headersWritten).toEqual(['Detail_Order']);
    const headerWrite = sheetsCalls().find((c) => c.url.endsWith('/values:batchUpdate'));
    expect(headerWrite.body.data).toEqual([{ range: "'Detail_Order'!J1:J1", majorDimension: 'ROWS', values: [['status_kerja']] }]);
  });

  it('header berbeda → error, tidak ditimpa', async () => {
    mockFetch((c) => {
      if (c.url.includes('fields=sheets')) {
        return json({ sheets: Object.keys(SCHEMA).map((title, i) => ({ properties: { title, sheetId: i } })) });
      }
      if (c.url.includes('values:batchGet')) {
        return json({
          valueRanges: Object.keys(SCHEMA).map((n) =>
            n === 'Layanan' ? { values: [['id_layanan', 'nama', 'harga', 'fee_teknisi', 'aktif']] } : { values: [SCHEMA[n]] },
          ),
        });
      }
      throw new Error('tidak boleh menulis');
    });
    await expect(ensureSheets(env)).rejects.toThrow(/Header sheet Layanan tidak sesuai PRD §10/);
  });
});

describe('batchWrite remove', () => {
  it('hapus baris = deleteDimension, paling akhir dan dari baris terbawah', async () => {
    const { sheetsCalls } = mockFetch((c) => {
      if (c.url.includes('fields=sheets')) {
        return json({ sheets: Object.keys(SCHEMA).map((title, i) => ({ properties: { title, sheetId: 100 + i } })) });
      }
      return json({ replies: [] });
    });
    await batchWrite(env, {
      update: [{ sheet: 'Order', row: 3, values: { status: 'Proses', tanggal_selesai: '' } }],
      remove: [{ sheet: 'Fee_Staf', row: 4 }, { sheet: 'Fee_Staf', row: 9 }],
    });
    const writes = sheetsCalls().filter((c) => c.url.endsWith(':batchUpdate'));
    expect(writes).toHaveLength(1);
    const reqs = writes[0].body.requests;
    expect(reqs.slice(-2).map((r) => r.deleteDimension.range)).toEqual([
      { sheetId: 105, dimension: 'ROWS', startIndex: 8, endIndex: 9 },
      { sheetId: 105, dimension: 'ROWS', startIndex: 3, endIndex: 4 },
    ]);
    expect(reqs.slice(0, -2).every((r) => r.updateCells)).toBe(true);
  });
});
