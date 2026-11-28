import { describe, it, expect } from 'vitest';
import { fitSize } from '../src/lib/compressImage.js';

describe('fitSize', () => {
  it('membatasi sisi terpanjang 1280 px dengan rasio tetap', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 1280, height: 960 });
    expect(fitSize(3000, 4000)).toEqual({ width: 960, height: 1280 });
  });
  it('tidak memperbesar gambar kecil', () => {
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
