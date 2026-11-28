import { compressImage } from '../../lib/compressImage.js';
import { uploadFoto } from '../../lib/api.js';

/** Kompres di browser lalu unggah. Melempar Error berpesan Indonesia jika gagal. */
export async function kompresDanUnggah(idOrder, idDetail, file) {
  const blob = await compressImage(file);
  return uploadFoto(idOrder, idDetail, blob);
}
