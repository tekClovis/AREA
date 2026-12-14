import { describe, expect, it } from 'vitest';
import { createToken, hashToken } from './confirmation-token';

describe('confirmation token', () => {
  it('is 43 url-safe characters', () => {
    expect(createToken().token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('hashes to the stored hash', () => {
    const { token, hash } = createToken();
    expect(hashToken(token).equals(hash)).toBe(true);
  });

  it('differs on every call', () => {
    expect(createToken().token).not.toBe(createToken().token);
  });
});
