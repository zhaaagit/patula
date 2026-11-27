// Hash password & sesi (PRD NFR-06, CLAUDE.md aturan 8).
// Tahap 2: hashPassword (dipakai seed). verifyPassword dan sesi menyusul di Tahap 4.

export const PBKDF2_ITERATIONS = 100000; // batas maksimum Web Crypto di Workers; jangan dinaikkan
const SALT_BYTES = 16;
const HASH_BITS = 256;

function toBase64(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin);
}

export async function pbkdf2(password, salt, iterations = PBKDF2_ITERATIONS) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, HASH_BITS);
}

/** → 'pbkdf2$100000$<salt_b64>$<hash_b64>' dengan salt acak per pengguna. */
export async function hashPassword(password) {
  if (typeof password !== 'string' || password === '') throw new Error('Password wajib diisi');
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await pbkdf2(password, salt);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}
