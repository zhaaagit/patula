// Hash password, sesi bertanda tangan, dan cookie (PRD F-01, NFR-06, CLAUDE.md aturan 8).
// Hanya Web Crypto, jalan di Cloudflare Workers dan Node ≥ 19.

export const PBKDF2_ITERATIONS = 100000; // batas maksimum Web Crypto di Workers; jangan dinaikkan
const SALT_BYTES = 16;
const HASH_BITS = 256;

export const SESSION_COOKIE = 'patula_session';
export const SESSION_MAX_AGE = 7 * 24 * 60 * 60; // 7 hari (detik)

const enc = new TextEncoder();

function toBase64(bytes) {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(s) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

const toBase64Url = (bytes) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (s) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/'));

/** Bandingkan dua byte array tanpa berhenti di byte pertama yang beda (waktu-konstan). */
export function timingSafeEqual(a, b) {
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// ---------------------------------------------------------------------------
// Password
// ---------------------------------------------------------------------------

export async function pbkdf2(password, salt, iterations = PBKDF2_ITERATIONS) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, HASH_BITS);
}

/** → 'pbkdf2$100000$<salt_b64>$<hash_b64>' dengan salt acak per pengguna. */
export async function hashPassword(password) {
  if (typeof password !== 'string' || password === '') throw new Error('Password wajib diisi');
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await pbkdf2(password, salt);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

// Hash tiruan agar waktu respons login sama walau username tidak ada.
const DUMMY_HASH = `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(new Uint8Array(SALT_BYTES))}$${toBase64(new Uint8Array(HASH_BITS / 8))}`;

/** true jika password cocok dengan password_hash. Format rusak → false (tidak melempar). */
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string') return false;
  const parts = typeof stored === 'string' ? stored.split('$') : [];
  const valid = parts.length === 4 && parts[0] === 'pbkdf2';
  const [, iterStr, saltB64, hashB64] = valid ? parts : DUMMY_HASH.split('$');
  const iterations = Number(iterStr);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS) return false;
  let salt, expected;
  try {
    salt = fromBase64(saltB64);
    expected = fromBase64(hashB64);
  } catch {
    return false;
  }
  const actual = await pbkdf2(password, salt, iterations);
  return timingSafeEqual(actual, expected) && valid;
}

/** Jalankan PBKDF2 sekali dengan hasil selalu false (dipakai saat username tidak ditemukan). */
export const verifyDummy = (password) => verifyPassword(String(password ?? ''), DUMMY_HASH).then(() => false);

// ---------------------------------------------------------------------------
// Sesi: '<payload_b64url>.<hmac_b64url>', payload = { id_pengguna, peran, exp }
// ---------------------------------------------------------------------------

async function hmacKey(secret) {
  if (!secret) throw new Error('SESSION_SECRET belum diisi');
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

/** Buat token sesi. exp = detik Unix (sekarang + 7 hari). */
export async function signSession({ id_pengguna, peran }, secret, now = Date.now()) {
  const exp = Math.floor(now / 1000) + SESSION_MAX_AGE;
  const payload = toBase64Url(enc.encode(JSON.stringify({ id_pengguna, peran, exp })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload));
  return `${payload}.${toBase64Url(sig)}`;
}

/** → { id_pengguna, peran, exp } jika tanda tangan sah dan belum kedaluwarsa; selain itu null. */
export async function verifySession(token, secret, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined) return null;
  try {
    // crypto.subtle.verify membandingkan HMAC secara waktu-konstan.
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromBase64Url(sig), enc.encode(payload));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    if (!data || typeof data.id_pengguna !== 'string' || !Number.isFinite(data.exp)) return null;
    if (data.exp <= Math.floor(now / 1000)) return null;
    return data;
  } catch (err) {
    if (err.message === 'SESSION_SECRET belum diisi') throw err;
    return null;
  }
}

// ---------------------------------------------------------------------------
// Cookie
// ---------------------------------------------------------------------------

/** Ambil nilai cookie dari header Cookie. */
export function readCookie(request, name = SESSION_COOKIE) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export const sessionCookie = (token) =>
  `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE}`;

export const clearSessionCookie = () =>
  `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
