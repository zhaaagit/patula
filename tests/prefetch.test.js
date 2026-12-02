// Uji prefetch menu (Tahap 11): hover menu lalu klik harus menghasilkan SATU request,
// karena prefetch dan halaman memakai path cache yang sama.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const panggilan = [];

globalThis.fetch = vi.fn(async (url) => {
  panggilan.push(url);
  return { ok: true, status: 200, json: async () => ({ orders: [], expenses: [], staff: [] }) };
});

const api = await import('../src/lib/api.js');
const { prefetch } = await import('../src/components/layout/prefetch.js');

beforeEach(() => {
  panggilan.length = 0;
  api.clearCache();
});

describe('prefetch menu', () => {
  it('/orders: prefetch lalu halaman hanya 1 request', async () => {
    prefetch('/orders');
    await api.getOrders({ status: 'Proses', q: '', from: '', to: '' }); // panggilan dari Orders.jsx
    await api.getOrders({ status: 'Proses', q: '', from: '', to: '' });
    expect(panggilan).toHaveLength(1);
    expect(panggilan[0]).toBe('/api/orders?status=Proses');
  });

  it('/expenses: prefetch lalu halaman hanya 1 request', async () => {
    prefetch('/expenses');
    await api.getExpenses({});
    expect(panggilan).toHaveLength(1);
  });

  it('/fees: prefetch lalu halaman hanya 1 request', async () => {
    prefetch('/fees');
    await api.getMyFees({});
    expect(panggilan).toHaveLength(1);
  });

  it('/services: prefetch owner (all=1) cocok dengan halaman Layanan', async () => {
    prefetch('/services');
    await api.getServices({ all: true });
    expect(panggilan).toHaveLength(1);
    expect(panggilan[0]).toBe('/api/services?all=1');
  });

  it('/users: prefetch lalu halaman hanya 1 request', async () => {
    prefetch('/users');
    await api.getUsers();
    expect(panggilan).toHaveLength(1);
  });

  it('hover berulang tidak menambah request', async () => {
    prefetch('/orders');
    prefetch('/orders');
    prefetch('/orders');
    await api.getOrders({ status: 'Proses', q: '', from: '', to: '' });
    expect(panggilan).toHaveLength(1);
  });
});
