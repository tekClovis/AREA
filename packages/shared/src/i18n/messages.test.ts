import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { languageNames, type Language } from './languages.ts';

// Read from disk: Node's test runner cannot import JSON the way Vite and Metro do.
const load = (lang: Language): unknown =>
  JSON.parse(readFileSync(new URL(`./${lang}.json`, import.meta.url), 'utf8'));

// Every leaf as `a.b.c`, so a missing or extra key shows by name.
function keys(node: unknown, prefix = ''): string[] {
  if (typeof node !== 'object' || node === null) return [prefix];
  return Object.entries(node).flatMap(([k, v]) =>
    keys(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe('messages', () => {
  const languages = Object.keys(languageNames) as Language[];

  it('every language has exactly the keys of en', () => {
    for (const lang of languages) {
      assert.deepEqual(keys(load(lang)).sort(), keys(load('en')).sort(), lang);
    }
  });

  it('every message is a non-empty string', () => {
    for (const lang of languages) {
      const json = load(lang);
      for (const key of keys(json)) {
        const value = key
          .split('.')
          .reduce<unknown>((n, k) => (n as Record<string, unknown>)[k], json);
        assert.ok(typeof value === 'string' && value !== '', `${lang}: ${key}`);
      }
    }
  });
});
