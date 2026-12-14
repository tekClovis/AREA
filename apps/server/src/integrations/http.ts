import { type NodeContext, PermanentNodeError } from '../nodes/node';

// The token of the node's connection; none means the user must connect again.
export function requireToken(context: NodeContext, provider: string): string {
  const token = context.connection?.accessToken;
  if (!token)
    throw new PermanentNodeError('needs_reauth', `${provider}: no connection`);
  return token;
}

// A provider's non-2xx answer as ADR 0007 (Failures) classes it: a PermanentNodeError
// fails at once, a plain Error is retried by pg-boss.
export function toNodeError(res: Response, provider: string): Error {
  const detail = `${provider} HTTP ${res.status}`;
  if (res.status === 401)
    return new PermanentNodeError('needs_reauth', `${detail}: token rejected`);
  const rateLimited =
    res.status === 403 &&
    (res.headers.get('x-ratelimit-remaining') === '0' ||
      res.headers.has('retry-after'));
  if (
    rateLimited ||
    res.status === 408 ||
    res.status === 429 ||
    res.status >= 500
  )
    return new Error(detail);
  // Other 4xx, and 3xx: a moved resource does not come back by retrying.
  return new PermanentNodeError('provider_error', detail);
}
