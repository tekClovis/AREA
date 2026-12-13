import { describe, expect, it } from 'vitest';
import { fromText, kindOf, toText } from './value';

describe('value', () => {
  it.each(['Crash on start', '', 42, -1.5, 0, 1e-7, 1e21, true, false, null])(
    'reads back what it writes: %j',
    (value) => {
      const kind = kindOf(value);
      expect(kind).toBeDefined();
      expect(fromText(kind!, toText(value))).toBe(value);
    },
  );

  it('writes arrays and objects as JSON, with no kind', () => {
    expect(toText(['bug', 'ui'])).toBe('["bug","ui"]');
    expect(toText({ login: 'jo' })).toBe('{"login":"jo"}');
    expect(kindOf(['bug'])).toBeUndefined();
    expect(kindOf({})).toBeUndefined();
  });

  it.each([
    ['number', '0x2A'],
    ['number', '4.2e1'],
    ['number', ' 42 '],
    ['number', '1.50'],
    ['number', ''],
    ['boolean', 'True'],
    ['null', ''],
  ] as const)('refuses a %s written %j', (kind, text) => {
    expect(fromText(kind, text)).toBeUndefined();
  });
});
