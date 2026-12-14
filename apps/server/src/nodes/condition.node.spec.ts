import { describe, expect, it } from 'vitest';
import {
  CONDITION_NODE_TYPE,
  conditionInputSchema,
  conditionNode,
  conditionParamsSchema,
  evaluateCondition,
  selectConditionSuccessor,
} from './condition.node';
import { PermanentNodeError } from './node';

// The error bad input raises, to compare by code.
const invalidParams = (run: () => unknown) => {
  expect(run).toThrow(PermanentNodeError);
  expect(run).toThrow(/^invalid_params: /);
};

describe('conditionNode', () => {
  it('exposes core.condition metadata and validates raw params', () => {
    expect(conditionNode.kind).toBe('condition');
    expect(conditionNode.type).toBe(CONDITION_NODE_TYPE);
    expect(conditionNode.publishes).toEqual([]);
    expect(conditionNode.typedParams).toEqual(['value']);
    expect(conditionNode.params).toBe(conditionParamsSchema);
    expect(conditionNode.evaluate).toBe(evaluateCondition);
    expect(
      conditionParamsSchema.safeParse({
        value: '{{ trigger.labels }}',
        operator: 'includes',
        operand: 'bug',
      }).success,
    ).toBe(true);
    expect(
      conditionParamsSchema.safeParse({
        value: '',
        operator: 'equals',
        operand: 'x',
      }).success,
    ).toBe(false);
    expect(
      conditionParamsSchema.safeParse({
        value: '{{ trigger.title }}',
        operator: 'regex',
        operand: 'x',
      }).success,
    ).toBe(false);
  });

  it('accepts the typed value substitution gives, which the saved schema refuses', () => {
    const substituted = {
      value: ['bug'],
      operator: 'includes',
      operand: 'bug',
    };
    expect(conditionParamsSchema.safeParse(substituted).success).toBe(false);
    expect(conditionInputSchema.safeParse(substituted).success).toBe(true);
    expect(evaluateCondition(substituted)).toBe(true);
  });

  describe('bad input', () => {
    it.each([
      ['an unknown operator', { value: 'x', operator: 'regex', operand: 'x' }],
      ['a missing value', { operator: 'equals', operand: 'x' }],
      ['a missing operand', { value: 'x', operator: 'equals' }],
      ['no params at all', null],
    ])('fails on %s instead of taking a branch', (_, input) => {
      invalidParams(() => evaluateCondition(input));
    });

    it.each(['contains', 'includes'] as const)(
      'fails on an empty operand for %s, on save and at run time',
      (operator) => {
        invalidParams(() =>
          conditionNode.validate?.({
            value: '{{ a.b }}',
            operator,
            operand: '',
          }),
        );
        invalidParams(() =>
          evaluateCondition({ value: ['x'], operator, operand: '' }),
        );
      },
    );

    it('allows an empty operand for equals', () => {
      expect(() =>
        conditionNode.validate?.({
          value: '{{ a.b }}',
          operator: 'equals',
          operand: '',
        }),
      ).not.toThrow();
      expect(
        evaluateCondition({ value: '', operator: 'equals', operand: '' }),
      ).toBe(true);
    });
  });

  describe('equals', () => {
    it('compares strings', () => {
      expect(
        evaluateCondition({
          value: 'open',
          operator: 'equals',
          operand: 'open',
        }),
      ).toBe(true);
      expect(
        evaluateCondition({
          value: 'open',
          operator: 'equals',
          operand: 'closed',
        }),
      ).toBe(false);
    });

    it('converts operand to number when value is a number', () => {
      expect(
        evaluateCondition({ value: 42, operator: 'equals', operand: '42' }),
      ).toBe(true);
      expect(
        evaluateCondition({ value: 0, operator: 'equals', operand: '0' }),
      ).toBe(true);
      expect(
        evaluateCondition({ value: 0, operator: 'equals', operand: '' }),
      ).toBe(false);
      expect(
        evaluateCondition({ value: 42, operator: 'equals', operand: 'abc' }),
      ).toBe(false);
    });

    it('takes only numbers written as the app writes them', () => {
      expect(
        evaluateCondition({ value: -1.5, operator: 'equals', operand: '-1.5' }),
      ).toBe(true);
      expect(
        evaluateCondition({ value: 1e-7, operator: 'equals', operand: '1e-7' }),
      ).toBe(true);
      for (const operand of ['0x2A', '4.2e1', ' 42 ', '42.', '+42', '042'])
        expect(
          evaluateCondition({ value: 42, operator: 'equals', operand }),
        ).toBe(false);
    });

    it('converts operand to boolean when value is a boolean', () => {
      expect(
        evaluateCondition({ value: true, operator: 'equals', operand: 'true' }),
      ).toBe(true);
      expect(
        evaluateCondition({
          value: false,
          operator: 'equals',
          operand: 'false',
        }),
      ).toBe(true);
      expect(
        evaluateCondition({
          value: true,
          operator: 'equals',
          operand: 'false',
        }),
      ).toBe(false);
      expect(
        evaluateCondition({ value: true, operator: 'equals', operand: '1' }),
      ).toBe(false);
    });
  });

  describe('contains', () => {
    it('checks substring on strings and stringified primitives', () => {
      expect(
        evaluateCondition({
          value: 'Fix login bug',
          operator: 'contains',
          operand: 'login',
        }),
      ).toBe(true);
      expect(
        evaluateCondition({
          value: 'Fix login bug',
          operator: 'contains',
          operand: 'logout',
        }),
      ).toBe(false);
      expect(
        evaluateCondition({
          value: 12345,
          operator: 'contains',
          operand: '234',
        }),
      ).toBe(true);
    });

    it('returns false for arrays and objects', () => {
      expect(
        evaluateCondition({
          value: ['bug'],
          operator: 'contains',
          operand: 'bug',
        }),
      ).toBe(false);
    });
  });

  describe('includes', () => {
    it('checks membership in arrays with typed operand conversion', () => {
      expect(
        evaluateCondition({
          value: ['enhancement', 'bug'],
          operator: 'includes',
          operand: 'bug',
        }),
      ).toBe(true);
      expect(
        evaluateCondition({
          value: ['enhancement'],
          operator: 'includes',
          operand: 'bug',
        }),
      ).toBe(false);
      expect(
        evaluateCondition({
          value: [1, 2, 3],
          operator: 'includes',
          operand: '2',
        }),
      ).toBe(true);
      expect(
        evaluateCondition({
          value: [true, false],
          operator: 'includes',
          operand: 'true',
        }),
      ).toBe(true);
    });

    it('returns false when value is not an array', () => {
      expect(
        evaluateCondition({
          value: 'bug',
          operator: 'includes',
          operand: 'bug',
        }),
      ).toBe(false);
    });
  });

  describe('selectConditionSuccessor', () => {
    it('routes to then when true and else when false', () => {
      const successors = { then: 'n2', else: 'n3' };
      expect(selectConditionSuccessor(true, successors)).toBe('n2');
      expect(selectConditionSuccessor(false, successors)).toBe('n3');
      expect(
        selectConditionSuccessor(false, { then: 'n2', else: null }),
      ).toBeNull();
    });
  });
});
