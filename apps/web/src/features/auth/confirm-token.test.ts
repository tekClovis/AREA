import { describe, expect, it } from 'vitest';
import { parseConfirmToken } from './confirm-token.ts';

describe('parseConfirmToken', () => {
  it('reads the token from the fragment', () => {
    expect(parseConfirmToken('#token=abc123')).toBe('abc123');
    expect(parseConfirmToken('token=abc123')).toBe('abc123');
  });

  it('decodes it', () => {
    expect(parseConfirmToken('#token=a%2Bb')).toBe('a+b');
  });

  it.each(['', '#', '#token=', '#other=1'])('is null for %j', (hash) => {
    expect(parseConfirmToken(hash)).toBeNull();
  });
});
