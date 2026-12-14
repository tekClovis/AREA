import { describe, expect, it } from 'vitest';
import { formatDate } from './workflows.ts';

describe('formatDate', () => {
  it.each([
    ['en', 'Dec 3, 2026'],
    ['fr', '3 déc. 2026'],
  ] as const)('formats in %s', (lang, expected) => {
    expect(formatDate('2026-12-03T10:00:00Z', lang)).toBe(expected);
  });
});
