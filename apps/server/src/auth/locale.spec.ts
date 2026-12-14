import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, LOCALES, pickLocale } from './locale';

describe('pickLocale', () => {
  it.each([
    [undefined, 'en'],
    ['fr', 'fr'],
    ['fr-FR,fr;q=0.9,en;q=0.8', 'fr'],
    ['en-US,fr;q=0.5', 'en'],
    ['de,fr;q=0.8', 'fr'],
    ['fr;q=0,en;q=0.1', 'en'],
    [';;;q=x', 'en'],
  ])('reads %j as %s', (header, expected) => {
    expect(pickLocale(header)).toBe(expected);
  });

  it.each(LOCALES)('picks %s when it is the only tag', (l) => {
    expect(pickLocale(l)).toBe(l);
  });

  it('falls back to the default when no tag is supported', () => {
    expect(pickLocale('de,es;q=0.8')).toBe(DEFAULT_LOCALE);
  });

  it('ignores what follows the first 1000 characters', () => {
    expect(pickLocale('x'.repeat(1000) + ',fr')).toBe(DEFAULT_LOCALE);
  });
});
