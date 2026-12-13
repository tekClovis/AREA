// A published value as text (ADR 0007): `{{ }}` writes it with toText, a condition reads
// an operand back with fromText. fromText takes exactly what toText writes.

// Text → a value of that kind; undefined when the text is not one.
const PARSERS = {
  string: (text: string) => text,
  // Canonical form only: `1e-7` yes, `0x2A`, ` 42 ` or `1.50` no.
  number: (text: string) =>
    String(Number(text)) === text ? Number(text) : undefined,
  boolean: (text: string) =>
    text === 'true' ? true : text === 'false' ? false : undefined,
  null: (text: string) => (text === 'null' ? null : undefined),
} satisfies Record<string, (text: string) => unknown>;

export type ValueKind = keyof typeof PARSERS;

// undefined for arrays, objects and anything else without a text form of its own.
export function kindOf(value: unknown): ValueKind | undefined {
  const kind = value === null ? 'null' : typeof value;
  return Object.hasOwn(PARSERS, kind) ? (kind as ValueKind) : undefined;
}

// Scalars via `String()`, arrays and objects as JSON.
export function toText(value: unknown): string {
  return kindOf(value) === undefined ? JSON.stringify(value) : String(value);
}

export function fromText(kind: ValueKind, text: string): unknown {
  return PARSERS[kind](text);
}
