import { describe, expect, it } from 'vitest';
import { changeLanguage, initI18n, pickLanguage } from './i18n.ts';

describe('pickLanguage', () => {
  it.each([
    ['fr', 'en-US', 'fr'], // saved choice wins
    ['de', 'fr-CA', 'fr'], // unsupported saved → browser
    [null, 'FR-fr', 'fr'], // case-insensitive prefix
    [null, 'de-DE', 'en'], // unsupported browser → en
    [null, undefined, 'en'],
  ])('pickLanguage(%s, %s) is %s', (saved, browser, expected) => {
    expect(pickLanguage(saved, browser)).toBe(expected);
  });
});

describe('changeLanguage', () => {
  it('saves the choice and sets <html lang>', async () => {
    await initI18n();
    await changeLanguage('fr');
    expect(localStorage.getItem('language')).toBe('fr');
    expect(document.documentElement.lang).toBe('fr');
  });
});
