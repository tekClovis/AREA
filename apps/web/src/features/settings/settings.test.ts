import { describe, expect, it } from 'vitest';
import { avatarLetter, isColorScheme } from './settings.ts';

describe('avatarLetter', () => {
  it.each([
    ['jo@example.com', 'J'],
    ['élodie@example.fr', 'É'],
    ['', '?'],
  ])('%s → %s', (email, expected) => {
    expect(avatarLetter(email)).toBe(expected);
  });
});

describe('isColorScheme', () => {
  it.each(['light', 'dark', 'auto'])('accepts %s', (value) => {
    expect(isColorScheme(value)).toBe(true);
  });

  it('refuses anything else', () => {
    expect(isColorScheme('sepia')).toBe(false);
  });
});
