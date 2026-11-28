// Kompres foto di browser sebelum diunggah (PRD F-05):
// sisi terpanjang maks 1280 px, JPEG kualitas 0,8.

export const MAX_SISI = 1280;
export const KUALITAS = 0.8;

/** Ukuran hasil: sisi terpanjang dibatasi `max`, tidak pernah diperbesar. */
export function fitSize(width, height, max = MAX_SISI) {
  const skala = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * skala)), height: Math.max(1, Math.round(height * skala)) };
}

/**
 * @param {File|Blob} file gambar dari kamera/galeri
 * @returns {Promise<Blob>} JPEG hasil kompres
 */
export async function compressImage(file, { max = MAX_SISI, quality = KUALITAS } = {}) {
  if (!file || !file.type?.startsWith('image/')) throw new Error('File harus berupa gambar');
  let bitmap;
  try {
    // imageOrientation: foto HP yang diputar via EXIF tetap tegak
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Foto tidak bisa dibaca, coba foto lain');
  }
  const { width, height } = fitSize(bitmap.width, bitmap.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // PNG/WEBP transparan → latar putih, bukan hitam
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('Gagal mengompres foto');
  return blob;
}
