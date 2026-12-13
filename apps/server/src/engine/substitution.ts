// `{{ <nodeId>.<key> }}` substitution (ADR 0007). Data only: one regex pass, values looked
// up by name in earlier nodes' outputs, nothing evaluated. An inserted value is never
// rescanned, so an issue titled `{{ n2.url }}` stays text.
import { PermanentNodeError } from '../nodes/node';

// node id → its published output (`node_run.output`, null when the node published none).
export type NodeOutputs = Readonly<
  Record<string, Readonly<Record<string, unknown>> | null | undefined>
>;

export type Reference = { nodeId: string; key: string };

// Anything else (`{{foo}}`, `{{ a.b.c }}`, a lone `{{`) stays literal.
const REFERENCE_SOURCE = String.raw`\{\{ *([a-z0-9_]+)\.([A-Za-z0-9_]+) *\}\}`;

export function findReferences(text: string): Reference[] {
  return [...text.matchAll(new RegExp(REFERENCE_SOURCE, 'g'))].map((m) => ({
    nodeId: m[1] as string,
    key: m[2] as string,
  }));
}

// Missing = no output for the node, key not published, or null/undefined. `""`, `[]`, `0`
// and `false` are values. Own properties only, so `{{ trigger.constructor }}` or
// `{{ __proto__.x }}` cannot reach the prototype chain.
function lookup(outputs: NodeOutputs, nodeId: string, key: string): unknown {
  const output = Object.hasOwn(outputs, nodeId) ? outputs[nodeId] : undefined;
  const value =
    output !== undefined && output !== null && Object.hasOwn(output, key)
      ? output[key]
      : undefined;
  if (value === null || value === undefined)
    throw new PermanentNodeError('missing_value', `${nodeId}.${key}`);
  return value;
}

function stringify(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}

export function substituteString(text: string, outputs: NodeOutputs): string {
  return text.replace(new RegExp(REFERENCE_SOURCE, 'g'), (_match, id, key) =>
    stringify(lookup(outputs, id as string, key as string)),
  );
}

// A text that is exactly one reference keeps the value's type (the condition's `value`).
export function resolveValue(text: string, outputs: NodeOutputs): unknown {
  const only = new RegExp(`^${REFERENCE_SOURCE}$`).exec(text);
  if (only === null) return substituteString(text, outputs);
  return lookup(outputs, only[1] as string, only[2] as string);
}

export type SubstituteOptions = {
  // The node's `typedParams`: top-level params that keep the type of a lone reference.
  typedParams?: readonly string[];
};

// Substitutes in every string, at any depth; returns a copy. Where a reference may stand
// is checked on save (#59). Unknown out: re-parse with the node's schema before `run()`.
export function substituteParams(
  params: unknown,
  outputs: NodeOutputs,
  options: SubstituteOptions = {},
): unknown {
  const typedParams = new Set(options.typedParams);
  const walk = (value: unknown, typed: boolean): unknown => {
    if (typeof value === 'string')
      return typed
        ? resolveValue(value, outputs)
        : substituteString(value, outputs);
    if (Array.isArray(value)) return value.map((item) => walk(item, false));
    if (typeof value === 'object' && value !== null)
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, walk(item, false)]),
      );
    return value;
  };
  if (typeof params !== 'object' || params === null || Array.isArray(params))
    return walk(params, false);
  return Object.fromEntries(
    Object.entries(params).map(([key, item]) => [
      key,
      walk(item, typedParams.has(key)),
    ]),
  );
}
