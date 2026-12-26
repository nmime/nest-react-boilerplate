import { scryptSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hashPassword, hashToken, newToken, verifyPassword } from './credentials';

describe('passwords', () => {
  it('verify only against their own hash, whatever the keyboard produced', async () => {
    const hash = await hashPassword('Pâsswörd 1');
    expect(hash).toMatch(/^scrypt\$32768\$8\$3\$/);
    expect(await verifyPassword('Pâsswörd 1'.normalize('NFD'), hash)).toBe(true);
    expect(await verifyPassword('pâsswörd 1', hash)).toBe(false);
    expect(await hashPassword('Pâsswörd 1')).not.toBe(hash);
  });

  it('use the parameters stored in the hash, so old hashes survive a new cost', async () => {
    const salt = Buffer.from('0123456789abcdef');
    const key = scryptSync('old one', salt, 32, { N: 1024, r: 8, p: 1 });
    const old = `scrypt$1024$8$1$${salt.toString('base64url')}$${key.toString('base64url')}`;
    expect(await verifyPassword('old one', old)).toBe(true);
    expect(await verifyPassword('new one', old)).toBe(false);
  });

  it('never match an unknown account, and refuse a foreign format', async () => {
    expect(await verifyPassword('', undefined)).toBe(false);
    await expect(verifyPassword('x', '$2b$10$abc')).rejects.toThrow('format');
  });
});

describe('tokens', () => {
  it('have 256 bits and fit a Telegram start parameter; only their hash is stored', () => {
    const token = newToken();
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(newToken()).not.toBe(token);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toContain(token);
  });
});
