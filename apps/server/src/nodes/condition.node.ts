import { z } from 'zod';
import { defineCondition, PermanentNodeError } from './node';
import { fromText, kindOf } from './value';

export const CONDITION_NODE_TYPE = 'core.condition';

export const CONDITION_OPERATORS = ['equals', 'contains', 'includes'] as const;
export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

// Raw params validated on workflow save: `value` is a `{{ <nodeId>.<key> }}` reference
// (ADR 0007, Definition model & `{{ }}` substitution).
export const conditionParamsSchema = z.object({
  value: z.string().min(1),
  operator: z.enum(CONDITION_OPERATORS),
  operand: z.string(),
});

export type ConditionParams = z.infer<typeof conditionParamsSchema>;

// The params after substitution: a lone reference keeps its type (ADR 0007, Typing), so
// `value` may be an array, a number or a boolean.
export const conditionInputSchema = conditionParamsSchema.extend({
  value: z.unknown(),
});

export type ConditionInput = z.infer<typeof conditionInputSchema>;

export type ConditionSuccessors = {
  then: string | null;
  else: string | null;
};

// An empty operand makes `contains` always true; `equals ""` stays a real test.
function checkOperand({
  operator,
  operand,
}: Pick<ConditionParams, 'operator' | 'operand'>): void {
  if (operator !== 'equals' && operand === '')
    throw new PermanentNodeError(
      'invalid_params',
      `${operator}: empty operand`,
    );
}

// Converts the operand to the value's kind, then compares (ADR 0007).
function equalsTyped(value: unknown, operand: string): boolean {
  const kind = kindOf(value);
  return kind !== undefined && fromText(kind, operand) === value;
}

// One test per operator; the compiler refuses a missing or extra entry.
const OPERATORS: Record<
  ConditionOperator,
  (value: unknown, operand: string) => boolean
> = {
  equals: equalsTyped,
  contains: (value, operand) =>
    ['string', 'number', 'boolean'].includes(typeof value) &&
    String(value).includes(operand),
  includes: (value, operand) =>
    Array.isArray(value) && value.some((item) => equalsTyped(item, operand)),
};

export function evaluateCondition(input: unknown): boolean {
  const parsed = conditionInputSchema.safeParse(input);
  if (!parsed.success)
    throw new PermanentNodeError('invalid_params', parsed.error.message);
  checkOperand(parsed.data);
  const { value, operator, operand } = parsed.data;
  return OPERATORS[operator](value, operand);
}

export function selectConditionSuccessor(
  matched: boolean,
  successors: ConditionSuccessors,
): string | null {
  return matched ? successors.then : successors.else;
}

export const conditionNode = defineCondition({
  type: CONDITION_NODE_TYPE,
  params: conditionParamsSchema,
  publishes: [],
  typedParams: ['value'],
  validate: checkOperand,
  evaluate: evaluateCondition,
});
