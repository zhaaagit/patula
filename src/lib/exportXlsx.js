// Ekspor laporan ke .xlsx di browser (CLAUDE.md aturan 11). SheetJS dimuat dinamis hanya saat dipanggil.
import { getReportExport } from './api.js';

const URUTAN_SHEET = ['Ringkasan', 'Order', 'Pengeluaran', 'Fee'];
const KOLOM_UANG = new Set(['Nilai', 'Subtotal', 'Ongkir', 'Total', 'Nominal']);
const FORMAT_RUPIAH = '#,##0';

/** Lebar kolom (karakter) dari isi terpanjang, dibatasi 10–50. */
export function lebarKolom(rows, headers) {
  return headers.map((h) => ({
    wch: Math.min(50, Math.max(10, h.length + 2, ...rows.map((r) => String(r[h] ?? '').length + 2))),
  }));
}

/**
 * Unduh Laporan-Patula-{from}_{to}.xlsx berisi sheet Ringkasan, Order, Pengeluaran, Fee.
 * Sheet Ringkasan: kolom "Nilai" diberi format rupiah hanya pada baris uang (bukan jumlah order).
 */
export async function exportReport(from, to) {
  const [data, XLSX] = await Promise.all([getReportExport({ from, to }), import('xlsx')]);
  const wb = XLSX.utils.book_new();

  for (const nama of URUTAN_SHEET) {
    const rows = data.sheets[nama] ?? [];
    const headers = rows.length ? Object.keys(rows[0]) : nama === 'Ringkasan' ? ['Keterangan', 'Nilai'] : [];
    const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
    ws['!cols'] = lebarKolom(rows, headers);

    headers.forEach((h, c) => {
      if (!KOLOM_UANG.has(h)) return;
      rows.forEach((r, i) => {
        const jumlahBukanUang = nama === 'Ringkasan' && !/pendapatan|ongkir|fee|pengeluaran|laba/i.test(r.Keterangan);
        const cell = ws[XLSX.utils.encode_cell({ r: i + 1, c })];
        if (cell && typeof cell.v === 'number' && !jumlahBukanUang) cell.z = FORMAT_RUPIAH;
      });
    });
    XLSX.utils.book_append_sheet(wb, ws, nama);
  }

  XLSX.writeFile(wb, `Laporan-Patula-${data.periode.from}_${data.periode.to}.xlsx`);
}
