import { PermanentNodeError } from '../../nodes/node';
import { toNodeError } from '../http';

const API = 'https://api.github.com';

// `owner/name` as GitHub allows them, so a param can never change the request's path or
// query (`../user`, `a/b?x=`).
export const REPO = /^[A-Za-z0-9-]+\/(?!\.\.?$)[A-Za-z0-9._-]+$/;

// GET on the REST API: a path, or a `Link` URL of a page. Returns a 2xx or a 304 for
// `etag`; any other answer throws as ADR 0007 classes it.
export async function githubGet(
  pathOrUrl: string,
  token: string,
  signal: AbortSignal,
  etag?: string,
): Promise<Response> {
  const url = new URL(pathOrUrl, API);
  // The token only ever goes to the API, whatever a `Link` header says.
  if (url.origin !== API)
    throw new PermanentNodeError(
      'provider_error',
      `GitHub link to ${url.origin}`,
    );
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'AREA',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(etag ? { 'If-None-Match': etag } : {}),
    },
    redirect: 'manual',
    signal,
  });
  if (!res.ok && res.status !== 304) throw toNodeError(res, 'GitHub');
  return res;
}

// The next page's URL, from the `Link` header.
export const nextPage = (res: Response): string | undefined =>
  /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1];
