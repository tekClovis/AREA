import { describe, expect, it } from 'vitest';
import { toPointer } from './problem.filter';

describe('toPointer', () => {
  it('joins the Zod path as a JSON Pointer fragment', () => {
    expect(toPointer(['nodes', 2, 'params', 'text'])).toBe(
      '#/nodes/2/params/text',
    );
  });

  it('escapes ~ and / (RFC 6901)', () => {
    expect(toPointer(['a~b', 'c/d'])).toBe('#/a~0b/c~1d');
  });

  it('points at the whole body when the path is empty', () => {
    expect(toPointer([])).toBe('#');
  });
});
