import { describe, it, expect, vi } from 'vitest';

const sheets = {
  Ringkasan: [{ Keterangan: 'Jumlah order selesai', Nilai: 2 }, { Keterangan: 'Pendapatan', Nilai: 200000 }],
  Order: [{ 'No. Nota': 'PTL-261110-001', Subtotal: 100000, Total: 100000 }],
  Pengeluaran: [],
  Fee: [{ 'ID Fee': 'F1', Nominal: 30000 }],
};
vi.mock('../src/lib/api.js', () => ({ getReportExport: vi.fn(async () => ({ periode: { from: '2026-11-01', to: '2026-11-30' }, sheets })) }));
const written = {};
vi.mock('xlsx', async (orig) => {
  const real = await orig();
  const mod = { ...real, writeFile: (wb, name) => Object.assign(written, { wb, name }) };
  return { ...mod, default: mod };
});

const { exportReport, lebarKolom } = await import('../src/lib/exportXlsx.js');

describe('exportReport', () => {
  it('membuat 4 sheet, format rupiah, dan nama file', async () => {
    await exportReport('2026-11-01', '2026-11-30');
    expect(written.name).toBe('Laporan-Patula-2026-11-01_2026-11-30.xlsx');
    expect(written.wb.SheetNames).toEqual(['Ringkasan', 'Order', 'Pengeluaran', 'Fee']);
    const rk = written.wb.Sheets.Ringkasan;
    expect(rk.B2.z).toBeUndefined(); // jumlah order, bukan uang
    expect(rk.B3.z).toBe('#,##0');
    expect(written.wb.Sheets.Order.B2.z).toBe('#,##0');
  });
  it('lebarKolom dibatasi 10–50', () => {
    expect(lebarKolom([{ a: 'x'.repeat(100) }], ['a'])[0].wch).toBe(50);
    expect(lebarKolom([], ['a'])[0].wch).toBe(10);
  });
});
