import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TokenCipher, TokenCipherError, parseKeyring } from './token-cipher';

const k = () => randomBytes(32).toString('base64');
const raw = () => `v1:${k()},v2:${k()}`;

describe('TokenCipher', () => {
  it('round-trips', () => {
    const c = new TokenCipher(parseKeyring(raw(), 'v1'));
    expect(c.decrypt(c.encrypt('gho_secret'))).toBe('gho_secret');
  });

  it('uses a fresh IV each time', () => {
    const c = new TokenCipher(parseKeyring(raw(), 'v1'));
    expect(c.encrypt('x').equals(c.encrypt('x'))).toBe(false);
  });

  it('refuses a one-byte change at every position', () => {
    const c = new TokenCipher(parseKeyring(raw(), 'v1'));
    const blob = c.encrypt('gho_secret');
    for (let i = 0; i < blob.length; i++) {
      const bad = Buffer.from(blob);
      bad[i]! ^= 0x01;
      expect(() => c.decrypt(bad), `byte ${i}`).toThrow(TokenCipherError);
    }
  });

  it('refuses truncation, extension, unknown key id and empty input', () => {
    const c = new TokenCipher(parseKeyring(raw(), 'v1'));
    const blob = c.encrypt('x');
    expect(() => c.decrypt(blob.subarray(0, blob.length - 1))).toThrow(
      TokenCipherError,
    );
    expect(() => c.decrypt(Buffer.concat([blob, Buffer.from([0])]))).toThrow(
      TokenCipherError,
    );
    expect(() => c.decrypt(Buffer.alloc(0))).toThrow(TokenCipherError);
    const other = new TokenCipher(parseKeyring(`v9:${k()}`, 'v9'));
    expect(() => other.decrypt(blob)).toThrow(TokenCipherError);
  });

  it('supports rotation without a migration', () => {
    const keys = raw();
    const oldC = new TokenCipher(parseKeyring(keys, 'v1'));
    const newC = new TokenCipher(parseKeyring(keys, 'v2'));
    const old = oldC.encrypt('tok');
    expect(newC.decrypt(old)).toBe('tok');
    expect(newC.isCurrent(old)).toBe(false);
    const moved = newC.reencrypt(old);
    expect(newC.isCurrent(moved)).toBe(true);
    expect(newC.decrypt(moved)).toBe('tok');
  });

  it('rejects bad keyrings', () => {
    expect(() =>
      parseKeyring(`v1:${randomBytes(16).toString('base64')}`, 'v1'),
    ).toThrow();
    expect(() => parseKeyring(`v1:${k()}`, 'v2')).toThrow();
    expect(() => parseKeyring(`v1:${k()},v1:${k()}`, 'v1')).toThrow();
  });
  it('rejects malformed key entries', () => {
    const bad = [
      '', // empty data
      'v1', // no key
      'v1:',
      ':abc', // no id
      `v1:${k()}:extra`, // too many segments
      `bad.id:${k()}`, // bad char in id
      `${'a'.repeat(33)}:${k()}`, // id too long
      `v1:${k()},`, // , at end
    ];
    for (const entry of bad) {
      expect(() => parseKeyring(entry, 'v1'), entry).toThrow();
    }
  });
  it('rejects keys that are not canonical base64', () => {
    const good = k();
    // invalid character inserted: Buffer would skip it and still decode 32 bytes
    expect(() =>
      parseKeyring(`v1:${good.slice(0, 10)}!${good.slice(10)}`, 'v1'),
    ).toThrow('canonical base64');
    // padding removed
    expect(() => parseKeyring(`v1:${good.replace(/=+$/, '')}`, 'v1')).toThrow(
      'canonical base64',
    );
    // whitespace inside the key
    expect(() =>
      parseKeyring(`v1:${good.slice(0, 10)} ${good.slice(10)}`, 'v1'),
    ).toThrow('canonical base64');
  });
  it('refuses a blob shorter than header + IV + tag', () => {
    const c = new TokenCipher(parseKeyring(raw(), 'v1'));
    const header = Buffer.concat([Buffer.from([2]), Buffer.from('v1')]);
    // 27 bytes after header (minimum: 12 + 16 = 28) : blocked by length guard
    expect(() => c.decrypt(Buffer.concat([header, randomBytes(27)]))).toThrow(
      TokenCipherError,
    );
    // 28 bytes: passes the guard, fails authentication
    expect(() => c.decrypt(Buffer.concat([header, randomBytes(28)]))).toThrow(
      TokenCipherError,
    );
  });
  it('isCurrent is false for empty, truncated or foreign-key input', () => {
    const c = new TokenCipher(parseKeyring(raw(), 'v1'));
    expect(c.isCurrent(Buffer.alloc(0))).toBe(false);
    expect(c.isCurrent(Buffer.from([5, 0x76]))).toBe(false);
    const onV2 = new TokenCipher(parseKeyring(raw(), 'v2')).encrypt('x');
    expect(c.isCurrent(onV2)).toBe(false);
    expect(c.isCurrent(c.encrypt('x'))).toBe(true);
  });
});
