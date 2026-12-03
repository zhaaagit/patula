// Memastikan data tiruan (VITE_MOCK=1) mengikuti bentuk API.md.
import { describe, it, expect } from 'vitest';
import * as m from '../src/lib/mock.js';

describe('mock API', () => {
  it('42 layanan Lampiran A', async () => {
    const { services } = await m.getServices();
    expect(services).toHaveLength(42);
    expect(services[1]).toEqual({ id_layanan: 'LAY-002', nama_layanan: 'Fast Clean White', harga: 25000, fee_teknisi: 7500, aktif: true });
  });

  it('contoh POST /api/orders PRD §11', async () => {
    const res = await m.createOrder({
      id_pelanggan: 'PLG-0001',
      items: [
        { id_layanan: 'LAY-002', jenis_barang: 'Sneakers putih' },
        { id_layanan: 'LAY-012', jenis_barang: 'Sneakers putih (sol)', id_teknisi: null },
      ],
      jenis_antar: 'antar_berbayar', ongkir: 10000, id_pengantar: 'USR-03', metode_bayar: 'QRIS',
    });
    expect(res.id_order).toMatch(/^PTL-\d{6}-\d{3}$/);
    expect(res).toMatchObject({ subtotal: 65000, ongkir: 10000, total: 75000, jenis_antar: 'antar_berbayar' });
    expect(res.items[1]).toEqual({ id_detail: `${res.id_order}-02`, id_barang: `${res.id_order}-B2`, harga: 40000, fee_teknisi: 12000 });
    expect(res.wa_url).toMatch(/^https:\/\/wa\.me\/628\d+\?text=/);
  });

  it('BR-17: teknisi mengambil job sendiri; job orang lain → 409', async () => {
    const { id_order } = await m.createOrder({
      id_pelanggan: 'PLG-0001', items: [{ id_layanan: 'LAY-001', jenis_barang: 'x' }],
      jenis_antar: 'ambil_sendiri', ongkir: 0, id_pengantar: null, metode_bayar: 'Cash',
    });
    const id_detail = `${id_order}-01`;
    expect((await m.getOrders({ job: 'tersedia' })).orders.map((o) => o.id_order)).toContain(id_order);
    const r = await m.updateOrder(id_order, { items: [{ id_detail, ambil: true }] });
    expect(r.items[0].id_teknisi).toBe('USR-01'); // sesi mock default = owner
    expect((await m.getOrders({ job: 'saya' })).orders.map((o) => o.id_order)).toContain(id_order);
    await m.updateOrder(id_order, { items: [{ id_detail, id_teknisi: 'USR-02' }] });
    await expect(m.updateOrder(id_order, { items: [{ id_detail, ambil: true }] })).rejects.toMatchObject({ status: 409 });
  });

  it('ongkir > 0 pada antar_gratis ditolak 400', async () => {
    await expect(m.createOrder({
      id_pelanggan: 'PLG-0001', items: [{ id_layanan: 'LAY-001', jenis_barang: 'x' }],
      jenis_antar: 'antar_gratis', ongkir: 5000, id_pengantar: 'USR-02', metode_bayar: 'Cash',
    })).rejects.toMatchObject({ status: 400 });
  });

  it('pelanggan dobel → 409 dengan existing', async () => {
    await expect(m.createCustomer({ nama: 'X', no_hp: '081211110001' }))
      .rejects.toMatchObject({ status: 409, data: { existing: { id_pelanggan: 'PLG-0001' } } });
  });

  it('laporan: laba = pendapatan − fee − pengeluaran', async () => {
    const r = await m.getReports();
    const s = r.ringkasan;
    expect(s.laba_bersih).toBe(s.pendapatan - s.total_fee - s.total_pengeluaran);
  });

  it('pengeluaran khusus owner: staf 403, owner boleh', async () => {
    const asli = globalThis.localStorage;
    globalThis.localStorage = { getItem: () => 'USR-02', setItem: () => {} }; // staf
    await expect(m.getExpenses()).rejects.toMatchObject({ status: 403 });
    await expect(m.createExpense({ kategori: 'Sewa', nominal: 1000 })).rejects.toMatchObject({ status: 403 });
    globalThis.localStorage = { getItem: () => 'USR-01', setItem: () => {} }; // owner
    expect((await m.getExpenses()).kategori).toHaveLength(7);
    globalThis.localStorage = asli;
  });
});
