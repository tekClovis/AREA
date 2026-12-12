// The confirmation mail links to `${WEB_URL}/confirm#token=…` (ADR 0008): in the fragment,
// so it stays out of server logs and Referer.
export function parseConfirmToken(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('token');
  return token !== null && token !== '' ? token : null;
}
