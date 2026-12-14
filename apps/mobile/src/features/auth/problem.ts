// Turns a thrown API error into form messages. Every message is an i18n key from
// @area/shared (errors.<type>); nothing is written here. Same rules as the web app.
import { problemMessageKey } from '@area/shared';

export type FormProblem = {
  // Shown above the submit button.
  root?: string;
  // Shown under the field of the same name.
  fields: Record<string, string>;
};

// The RFC 9457 `type` of a thrown error, or undefined for a network error or a proxy page.
export function problemType(err: unknown): string | undefined {
  const info = (err as { info?: unknown } | null)?.info;
  if (typeof info !== 'object' || info === null) return undefined;
  const type = (info as { type?: unknown }).type;
  return typeof type === 'string' ? type : undefined;
}

export function toFormProblem(
  err: unknown,
  fieldNames: readonly string[],
): FormProblem {
  const type = problemType(err);
  if (type === undefined) return { root: 'errors.internal', fields: {} };
  const key = problemMessageKey(type);
  if (type === '/errors/email-taken' && fieldNames.includes('email')) {
    return { fields: { email: key } };
  }
  return { root: key, fields: {} };
}
