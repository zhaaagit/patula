// Uji cache GET di src/lib/api.js (Tahap 11): satu fetch untuk permintaan berulang,
// permintaan bersamaan digabung, dan cache dikosongkan setiap ada tulis.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const state = { panggilan: [], gagal: null, balasan: {} };

globalThis.fetch = vi.fn(async (url, opts = {}) => {
  const method = opts.method || 'GET';
  state.panggilan.push(`${method} ${url}`);
  if (state.gagal) return state.gagal;
  const body = state.balasan[url] ?? { ok: true };
  return { ok: true, status: 200, json: async () => body };
});

const { getOrders, getServices, createService, updateOrder, clearCache } = await import('../src/lib/api.js');

const jumlah = (awalan) => state.panggilan.filter((p) => p.startsWith(awalan)).length;

beforeEach(() => {
  state.panggilan = [];
  state.gagal = null;
  state.balasan = {};
  clearCache();
});

describe('cache GET', () => {
  it('permintaan berulang hanya memanggil fetch sekali', async () => {
    await getOrders({ status: 'Proses' });
    await getOrders({ status: 'Proses' });
    await getOrders({ status: 'Proses' });
    expect(jumlah('GET')).toBe(1);
  });

  it('filter berbeda memakai entri cache sendiri', async () => {
    await getOrders({ status: 'Proses' });
    await getOrders({ status: 'Selesai' });
    expect(jumlah('GET')).toBe(2);
  });

  it('permintaan bersamaan untuk path sama digabung jadi satu fetch', async () => {
    await Promise.all([getServices({ all: true }), getServices({ all: true }), getServices({ all: true })]);
    expect(jumlah('GET')).toBe(1);
  });

  it('tulis mengosongkan cache, jadi GET berikutnya mengambil data baru', async () => {
    await getOrders({ status: 'Proses' });
    await updateOrder('PTL-1', { metode_bayar: 'Cash' });
    await getOrders({ status: 'Proses' });
    expect(jumlah('PATCH')).toBe(1);
    expect(jumlah('GET')).toBe(2);
  });

  it('tulis yang gagal tetap mengosongkan cache', async () => {
    await getOrders({ status: 'Proses' });
    state.gagal = { ok: false, status: 409, json: async () => ({ error: 'Job sudah diambil' }) };
    await expect(updateOrder('PTL-1', { items: [] })).rejects.toThrow('Job sudah diambil');
    state.gagal = null;
    await getOrders({ status: 'Proses' });
    expect(jumlah('GET')).toBe(2);
  });

  it('balasan error tidak ikut disimpan di cache', async () => {
    state.gagal = { ok: false, status: 500, json: async () => ({ error: 'Terjadi kesalahan di server' }) };
    await expect(getOrders({ status: 'Proses' })).rejects.toThrow();
    state.gagal = null;
    const hasil = await getOrders({ status: 'Proses' });
    expect(hasil).toEqual({ ok: true });
    expect(jumlah('GET')).toBe(2);
  });

  it('POST layanan ikut mengosongkan cache layanan', async () => {
    await getServices({ all: true });
    await createService({ nama_layanan: 'Cuci', harga: 25000 });
    await getServices({ all: true });
    expect(jumlah('POST')).toBe(1);
    expect(jumlah('GET')).toBe(2);
  });

  it('GET yang dimulai sebelum tulis tidak menyimpan data usang ke cache', async () => {
    // GET lambat dimulai lebih dulu, lalu tulis selesai, baru GET lambat itu dijawab.
    let selesaikanLambat;
    const lambat = new Promise((resolve) => {
      selesaikanLambat = resolve;
    });
    const fetchAsli = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, opts = {}) => {
      const method = opts.method || 'GET';
      if (method === 'GET' && String(url).includes('orders')) {
        await lambat;
        return { ok: true, status: 200, json: async () => ({ orders: [{ id_order: 'LAMA' }] }) };
      }
      return fetchAsli(url, opts);
    });

    const permintaanLama = getOrders({ status: 'Proses' });
    await updateOrder('PTL-1', { metode_bayar: 'Cash' }); // memicu clearCache()
    selesaikanLambat();
    await permintaanLama;
    globalThis.fetch = fetchAsli;

    // Cache harus kosong: GET berikutnya benar-benar memanggil server lagi.
    state.panggilan = [];
    await getOrders({ status: 'Proses' });
    expect(jumlah('GET')).toBe(1);
  });
});
