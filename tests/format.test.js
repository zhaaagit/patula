import { describe, it, expect } from 'vitest';
import { formatRupiah, formatTanggal, formatTanggalJam } from '../src/lib/format.js';

describe('formatRupiah', () => {
  it('memakai titik ribuan tanpa spasi', () => {
    expect(formatRupiah(25000)).toBe('Rp25.000');
    expect(formatRupiah(1250000)).toBe('Rp1.250.000');
    expect(formatRupiah(0)).toBe('Rp0');
    expect(formatRupiah(-5000)).toBe('-Rp5.000');
  });
});

describe('formatTanggal', () => {
  it('tanggal YYYY-MM-DD tidak bergeser', () => {
    expect(formatTanggal('2026-11-19')).toBe('19/11/2026');
  });
  it('memakai zona Asia/Jakarta', () => {
    // 17:30 UTC = 00:30 WIB hari berikutnya
    expect(formatTanggal('2026-11-18T17:30:00Z')).toBe('19/11/2026');
    expect(formatTanggalJam('2026-11-19T14:30:00+07:00')).toBe('19/11/2026 14.30');
  });
  it('nilai tidak valid → string kosong', () => {
    expect(formatTanggal('bukan tanggal')).toBe('');
  });
});
