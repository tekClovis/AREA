// Orval mutator: platform-neutral fetch (global `fetch` exists in browsers, React Native and Node).
// The base URL is set at runtime because mobile reads the server address from storage.
// Base URL is the server origin only (e.g. `https://area.example`); generated paths already start with `/api`.
let baseUrl = '';

export function setBaseUrl(url: string): void {
  baseUrl = url.replace(/\/+$/, '');
}

export function getBaseUrl(): string {
  return baseUrl;
}

// Read on every request: the access token changes on each refresh. Per-call headers win.
let getHeaders: () => Record<string, string> = () => ({});

export function setHeaders(get: () => Record<string, string>): void {
  getHeaders = get;
}

// Orval picks up this exported name to type thrown errors: ErrorType<ProblemDetails | ...>.
export type ErrorType<TBody> = Error & { status: number; info: TBody };

// Called once when a request gets 401 `/errors/unauthorized` (expired access token). It
// refreshes the session and returns true to replay the request with the new headers.
let onUnauthorized: (() => Promise<boolean>) | null = null;

export function setUnauthorizedHandler(
  handler: (() => Promise<boolean>) | null,
): void {
  onUnauthorized = handler;
}

function isUnauthorized(err: unknown): boolean {
  const { status, info } = err as Partial<ErrorType<{ type?: unknown }>>;
  return status === 401 && info?.type === '/errors/unauthorized';
}

// Throws on non-2xx so TanStack Query's `isError` / `onError` fire with the typed body.
// T is Orval's `{ data, status, headers }` success type for the operation.
// Only `unauthorized` triggers the refresh: `invalid-credentials` and `invalid-token` are
// answers (wrong password, dead link), not an expired session.
export async function apiFetch<T>(url: string, init: RequestInit): Promise<T> {
  try {
    return await send<T>(url, init);
  } catch (err) {
    if (onUnauthorized === null || !isUnauthorized(err)) throw err;
    if (!(await onUnauthorized())) throw err;
    return send<T>(url, init);
  }
}

async function send<T>(url: string, init: RequestInit): Promise<T> {
  const headers = new Headers(getHeaders());
  new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  const res = await fetch(`${baseUrl}${url}`, { ...init, headers });
  const text = [204, 205, 304].includes(res.status) ? '' : await res.text();
  // Only parse declared JSON; a proxy's HTML error page stays as text.
  const isJson = res.headers.get('content-type')?.includes('json') ?? false;
  let data: unknown = undefined;
  if (text !== '') {
    try {
      data = isJson ? JSON.parse(text) : text;
    } catch (err) {
      // A malformed error body must still surface status; a malformed 2xx body is a real bug.
      if (res.ok) throw err;
      data = text;
    }
  }
  if (!res.ok) {
    throw Object.assign(new Error(`HTTP ${res.status}`), {
      status: res.status,
      info: data,
    });
  }
  return { data, status: res.status, headers: res.headers } as T;
}
