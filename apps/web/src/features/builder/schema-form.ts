// Our JSON Schema renderer's logic (ADR 0006): the catalogue's param schemas, as
// z.toJSONSchema writes them, turned into field descriptions and their checks.
import type { Language } from '@area/shared';

export type FieldKind =
  'text' | 'longText' | 'number' | 'boolean' | 'select' | 'unsupported';

export type Field = {
  key: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  // Accepts null: a required one is cleared to null, never removed.
  nullable?: boolean;
  options?: string[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
};

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

// Free text that reads better in a multi-line box.
const LONG_KEYS = new Set(['body', 'message', 'text', 'content']);
const LONG_TEXT = 255;

// z.toJSONSchema writes a nullable X as `anyOf [X, { type: 'null' }]` (constrained X) or
// `type: [X, 'null']` (plain X).
function unwrapNullable(schema: Json): { schema: Json; nullable: boolean } {
  if (Array.isArray(schema.type) && schema.type.includes('null')) {
    const rest = schema.type.filter((t) => t !== 'null');
    return rest.length === 1
      ? { schema: { ...schema, type: rest[0] }, nullable: true }
      : { schema, nullable: false };
  }
  const options = Array.isArray(schema.anyOf) ? schema.anyOf : undefined;
  if (!options) return { schema, nullable: false };
  const rest = options.filter((o) => !(isObject(o) && o.type === 'null'));
  const only = rest[0];
  return rest.length === 1 && isObject(only) && rest.length < options.length
    ? { schema: only, nullable: true }
    : { schema, nullable: false };
}

function kindOf(key: string, schema: Json): FieldKind {
  if (Array.isArray(schema.enum)) return 'select';
  switch (schema.type) {
    case 'string':
      return (num(schema.maxLength) ?? 0) > LONG_TEXT || LONG_KEYS.has(key)
        ? 'longText'
        : 'text';
    case 'integer':
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    default:
      return 'unsupported';
  }
}

export function fieldsOf(schema: unknown, lang: Language): Field[] {
  if (!isObject(schema) || !isObject(schema.properties)) return [];
  const required = new Set(
    Array.isArray(schema.required) ? schema.required : [],
  );
  return Object.entries(schema.properties).flatMap(([key, raw]) => {
    if (!isObject(raw)) return [];
    const { schema: inner, nullable } = unwrapNullable(raw);
    const label = isObject(raw.label) ? str(raw.label[lang]) : undefined;
    const field: Field = {
      key,
      label: label ?? key,
      kind: kindOf(key, inner),
      required: required.has(key),
    };
    if (nullable) field.nullable = true;
    if (Array.isArray(inner.enum)) field.options = inner.enum.map(String);
    const extra = {
      pattern: str(inner.pattern),
      minLength: num(inner.minLength),
      maxLength: num(inner.maxLength),
      minimum: num(inner.minimum),
      maximum: num(inner.maximum),
    };
    for (const [k, v] of Object.entries(extra))
      if (v !== undefined) Object.assign(field, { [k]: v });
    return [field];
  });
}

// The server checks a `{{ }}` reference (ADR 0007), so its text skips the pattern.
const REFERENCE = /\{\{/;

function matches(pattern: string, value: string): boolean {
  try {
    return new RegExp(pattern, 'u').test(value);
  } catch {
    // A pattern this browser cannot compile is left to the server.
    return true;
  }
}

// An i18n key for the first problem, or null.
export function checkField(field: Field, value: unknown): string | null {
  if (value === null && field.nullable) return null;
  if (value === undefined || value === null || value === '')
    return field.required ? 'builder.errors.required' : null;
  if (typeof value === 'number') {
    if (field.minimum !== undefined && value < field.minimum)
      return 'builder.errors.tooSmall';
    if (field.maximum !== undefined && value > field.maximum)
      return 'builder.errors.tooLarge';
    return null;
  }
  if (typeof value !== 'string') return null;
  if (field.minLength !== undefined && value.length < field.minLength)
    return 'builder.errors.tooShort';
  if (field.maxLength !== undefined && value.length > field.maxLength)
    return 'builder.errors.tooLong';
  if (field.pattern && !REFERENCE.test(value) && !matches(field.pattern, value))
    return 'builder.errors.pattern';
  return null;
}

// What a cleared field stores: null when the server requires the key, else no key.
export function emptyValue(field: Field): null | undefined {
  return field.required && field.nullable ? null : undefined;
}
