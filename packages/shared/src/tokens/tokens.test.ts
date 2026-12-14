import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tokens } from './tokens.ts';

describe('tokens', () => {
  it('light and dark name the same colours', () => {
    assert.deepEqual(
      Object.keys(tokens.color.dark).sort(),
      Object.keys(tokens.color.light).sort(),
    );
  });

  it('every colour is a 6-digit hex', () => {
    for (const scheme of [tokens.color.light, tokens.color.dark]) {
      for (const value of Object.values(scheme)) {
        assert.match(value, /^#[0-9A-F]{6}$/);
      }
    }
  });
});
