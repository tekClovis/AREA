import {
  type CookieRequest,
  type CookieResponse,
  readCookie,
  writeCookie,
} from './cookies';

// Shared by every browser redirect flow: Google login (#44) and service connect (#46).
// The `oauth_state` row and the cookie that binds it to the browser live as long.
export const STATE_TTL_SECONDS = 600;

export type RedirectResponse = CookieResponse & {
  status(code: number): RedirectResponse;
  location(url: string): RedirectResponse;
  end(): void;
};

export type StateCookie = {
  read(req: CookieRequest): string | undefined;
  set(req: CookieRequest, res: CookieResponse, state: string): void;
  clear(req: CookieRequest, res: CookieResponse): void;
};

// Binds `state` to the browser that started the flow (api.md §3). Lax: the callback is a
// top-level navigation from the provider.
export function stateCookie(name: string, path: string): StateCookie {
  const write = (
    req: CookieRequest,
    res: CookieResponse,
    value: string,
    maxAgeSeconds: number,
  ) =>
    writeCookie(req, res, name, value, {
      path,
      sameSite: 'lax',
      maxAgeSeconds,
    });
  return {
    read: (req) => readCookie(req, name),
    set: (req, res, state) => write(req, res, state, STATE_TTL_SECONDS),
    clear: (req, res) => write(req, res, '', 0),
  };
}

// Keeps a query value only when it is a single string: a repeated key is an array.
export function single(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// The Google callback's state cookie: set by the login start and by the link start (/me).
export const loginState = stateCookie('login_state', '/api/auth/google');
