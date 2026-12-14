// What one auth page hands to the next through React Router's `location.state`, which the
// browser keeps across a reload but a link someone opens elsewhere never carries.
export function emailFromState(state: unknown): string | null {
  const email = (state as { email?: unknown } | null)?.email;
  return typeof email === 'string' && email !== '' ? email : null;
}

export function confirmedFromState(state: unknown): boolean {
  return (state as { confirmed?: unknown } | null)?.confirmed === true;
}
