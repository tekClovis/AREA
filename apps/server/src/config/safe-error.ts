export type SafeError = {
  name: string;
  code?: string;
  constraint?: string;
  responseCode?: number;
};

// Postgres and nodemailer errors echo values (query params, recipients, `detail`) in their
// message and fields: log only the identifying codes, found along the cause chain.
export function safeError(err: unknown): SafeError {
  if (typeof err !== 'object' || err === null) return { name: typeof err };
  const { name, constructor } = err as {
    name?: unknown;
    constructor?: unknown;
  };
  const safe: SafeError = {
    name:
      // DrizzleQueryError leaves `name` at the default 'Error': the class name is the useful one.
      typeof name === 'string' && name !== 'Error'
        ? name
        : typeof constructor === 'function'
          ? constructor.name
          : 'Object',
  };
  const seen = new Set<object>();
  let current: unknown = err;
  while (
    typeof current === 'object' &&
    current !== null &&
    !seen.has(current)
  ) {
    seen.add(current);
    const fields = current as Record<string, unknown>;
    if (safe.code === undefined && typeof fields.code === 'string')
      safe.code = fields.code;
    if (safe.constraint === undefined && typeof fields.constraint === 'string')
      safe.constraint = fields.constraint;
    if (
      safe.responseCode === undefined &&
      typeof fields.responseCode === 'number'
    )
      safe.responseCode = fields.responseCode;
    current = fields.cause;
  }
  return safe;
}
