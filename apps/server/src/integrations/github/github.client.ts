import { z } from 'zod';
import { PermanentNodeError } from '../../nodes/node';
import { toNodeError } from '../http';

const API = 'https://api.github.com';

// `owner/name` as GitHub allows them, so a param can never change the request's path or
// query (`../user`, `a/b?x=`).
export const REPO = /^[A-Za-z0-9-]+\/(?!\.\.?$)[A-Za-z0-9._-]+$/;

// Checked in issuePath(): on save the param may still be `{{ trigger.number }}`.
const ISSUE_NUMBER = /^[1-9]\d{0,9}$/;

// The params of a node acting on an issue or a pull request: GitHub numbers them together.
// `number` is text, so it can hold a `{{ }}` reference (ADR 0007, Where).
export const issueParams = {
  repo: z.string().regex(REPO),
  number: z.string().min(1),
};

// `/repos/<repo>/issues/<number>/<rest>`. The number check also keeps the value from
// changing the request path (`1/../../user`).
export function issuePath(repo: string, number: string, rest: string): string {
  if (!ISSUE_NUMBER.test(number))
    throw new PermanentNodeError(
      'invalid_params',
      'number: not an issue number',
    );
  return `/repos/${repo}/issues/${number}/${rest}`;
}

type CallOptions = { etag?: string; json?: unknown };

// One call to the REST API: a path, or a `Link` URL of a page. Returns a 2xx or a 304 for
// `etag`; any other answer throws as ADR 0007 classes it.
async function send(
  pathOrUrl: string,
  token: string,
  signal: AbortSignal,
  { etag, json }: CallOptions = {},
): Promise<Response> {
  const url = new URL(pathOrUrl, API);
  // The token only ever goes to the API, whatever a `Link` header says.
  if (url.origin !== API)
    throw new PermanentNodeError(
      'provider_error',
      `GitHub link to ${url.origin}`,
    );
  const res = await fetch(url, {
    method: json === undefined ? 'GET' : 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'AREA',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(etag ? { 'If-None-Match': etag } : {}),
      ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(json === undefined ? {} : { body: JSON.stringify(json) }),
    redirect: 'manual',
    signal,
  }).catch((err: unknown) => {
    // A POST may have reached GitHub before the error: a retry could post twice. A GET
    // only reads, so pg-boss retries it (ADR 0007, Failures).
    if (json === undefined) throw err;
    const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
    throw new PermanentNodeError(
      timedOut ? 'timeout' : 'provider_error',
      `GitHub: no answer to POST ${url.pathname}`,
    );
  });
  if (!res.ok && res.status !== 304) throw toNodeError(res, 'GitHub');
  return res;
}

export const githubGet = (
  pathOrUrl: string,
  token: string,
  signal: AbortSignal,
  etag?: string,
): Promise<Response> => send(pathOrUrl, token, signal, { etag });

// POST with a JSON body. Not idempotent: the caller must not retry once GitHub said 2xx.
export const githubPost = (
  path: string,
  json: unknown,
  token: string,
  signal: AbortSignal,
): Promise<Response> => send(path, token, signal, { json });

// The next page's URL, from the `Link` header.
export const nextPage = (res: Response): string | undefined =>
  /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1];
