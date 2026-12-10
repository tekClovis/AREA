import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// Read from disk: Node's test runner cannot import JSON the way Vite and Metro do.
const load = (lang: string): unknown =>
  JSON.parse(readFileSync(new URL(`./${lang}.json`, import.meta.url), 'utf8'));

// Every leaf as `a.b.c`, so a missing or extra key shows by name.
function keys(node: unknown, prefix = ''): string[] {
  if (typeof node !== 'object' || node === null) return [prefix];
  return Object.entries(node).flatMap(([k, v]) =>
    keys(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe('messages', () => {
  it('fr has exactly the keys of en', () => {
    assert.deepEqual(keys(load('fr')).sort(), keys(load('en')).sort());
  });

  it('every message is a non-empty string', () => {
    for (const lang of ['en', 'fr']) {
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
