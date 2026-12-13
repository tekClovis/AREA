import { describe, expect, it } from 'vitest';
import { toIssue, toPointer } from './problem.filter';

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

describe('toIssue', () => {
  it("lifts a custom issue's own code and fields", () => {
    expect(
      toIssue({
        code: 'custom',
        path: ['nodes', 2, 'params', 'text'],
        message: 'Unknown reference',
        params: { code: 'unknown_reference', reference: 'trigger.subjct' },
        input: 'secret',
      }),
    ).toEqual({
      pointer: '#/nodes/2/params/text',
      code: 'unknown_reference',
      reference: 'trigger.subjct',
      detail: 'Unknown reference',
    });
  });

  it("keeps Zod's code and params, without the input", () => {
    expect(
      toIssue({
        code: 'too_small',
        path: ['password'],
        message: 'Too small',
        minimum: 12,
        origin: 'string',
        input: 'short',
      }),
    ).toEqual({
      pointer: '#/password',
      code: 'too_small',
      minimum: 12,
      origin: 'string',
      detail: 'Too small',
    });
  });
});
