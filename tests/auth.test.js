import { describe, it, expect } from 'vitest';
import { hashPassword, pbkdf2 } from '../server/auth.js';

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
