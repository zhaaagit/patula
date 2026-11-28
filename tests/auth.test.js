import { describe, it, expect } from 'vitest';
import {
  hashPassword,
  pbkdf2,
  verifyPassword,
  signSession,
  verifySession,
  readCookie,
  sessionCookie,
  clearSessionCookie,
  timingSafeEqual,
  SESSION_MAX_AGE,
} from '../server/auth.js';

describe('hashPassword', () => {
  it('format pbkdf2$100000$salt$hash dengan salt acak', async () => {
    const a = await hashPassword('rahasia123');
    const b = await hashPassword('rahasia123');
    expect(a).toMatch(/^pbkdf2\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(a).not.toBe(b);
    const [, iter, saltB64, hashB64] = a.split('$');
    const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
    expect(salt).toHaveLength(16);
    const again = new Uint8Array(await pbkdf2('rahasia123', salt, Number(iter)));
    expect(btoa(String.fromCharCode(...again))).toBe(hashB64);
  });

  it('menolak password kosong', async () => {
    await expect(hashPassword('')).rejects.toThrow('Password wajib diisi');
  });
});

describe('verifyPassword', () => {
  it('cocok untuk password benar, gagal untuk yang salah', async () => {
    const h = await hashPassword('rahasia123');
    expect(await verifyPassword('rahasia123', h)).toBe(true);
    expect(await verifyPassword('rahasia124', h)).toBe(false);
    expect(await verifyPassword('', h)).toBe(false);
  });

  it('hash rusak / kosong → false, tidak melempar', async () => {
    expect(await verifyPassword('x', '')).toBe(false);
    expect(await verifyPassword('x', null)).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$abc$def')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$100000$!!!$!!!')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$999999$AAAA$AAAA')).toBe(false);
  });
});

describe('timingSafeEqual', () => {
  it('membandingkan isi dan panjang', () => {
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 0]))).toBe(false);
  });
});

describe('sesi', () => {
  const SECRET = 'rahasia-sesi-uji-panjang-sekali';
  const now = Date.UTC(2026, 10, 19, 3, 0, 0);

  it('sign → verify mengembalikan id_pengguna, peran, exp 7 hari', async () => {
    const token = await signSession({ id_pengguna: 'USR-02', peran: 'staf', nama: 'x' }, SECRET, now);
    const s = await verifySession(token, SECRET, now);
    expect(s).toEqual({ id_pengguna: 'USR-02', peran: 'staf', exp: now / 1000 + SESSION_MAX_AGE });
  });

  it('kedaluwarsa setelah 7 hari', async () => {
    const token = await signSession({ id_pengguna: 'USR-02', peran: 'staf' }, SECRET, now);
    expect(await verifySession(token, SECRET, now + (SESSION_MAX_AGE - 1) * 1000)).not.toBeNull();
    expect(await verifySession(token, SECRET, now + SESSION_MAX_AGE * 1000)).toBeNull();
  });

  it('token diubah atau secret lain → null', async () => {
    const token = await signSession({ id_pengguna: 'USR-02', peran: 'staf' }, SECRET, now);
    const [payload, sig] = token.split('.');
    const forged = btoa(JSON.stringify({ id_pengguna: 'USR-01', peran: 'owner', exp: 9e9 }))
      .replace(/=+$/, '');
    expect(await verifySession(`${forged}.${sig}`, SECRET, now)).toBeNull();
    expect(await verifySession(token, 'secret-lain', now)).toBeNull();
    expect(await verifySession(`${payload}.`, SECRET, now)).toBeNull();
    expect(await verifySession(`${token}.x`, SECRET, now)).toBeNull();
    expect(await verifySession('sampah', SECRET, now)).toBeNull();
    expect(await verifySession(null, SECRET, now)).toBeNull();
  });

  it('SESSION_SECRET kosong → error jelas', async () => {
    await expect(signSession({ id_pengguna: 'USR-01', peran: 'owner' }, '')).rejects.toThrow(
      'SESSION_SECRET belum diisi',
    );
    await expect(verifySession('a.b', undefined)).rejects.toThrow('SESSION_SECRET belum diisi');
  });
});

describe('cookie', () => {
  it('atribut HttpOnly, Secure, SameSite=Lax, Path=/, 7 hari', () => {
    const c = sessionCookie('abc.def');
    expect(c).toBe('patula_session=abc.def; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800');
    expect(clearSessionCookie()).toContain('Max-Age=0');
  });

  it('readCookie mengambil cookie yang benar', () => {
    const req = new Request('http://x/', { headers: { Cookie: 'a=1; patula_session=tok.sig; b=2' } });
    expect(readCookie(req)).toBe('tok.sig');
    expect(readCookie(new Request('http://x/'))).toBeNull();
  });
});
