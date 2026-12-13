// The cookie that binds a connect flow to the browser that started it (docs/architecture/api.md §3).
export const CONNECT_STATE_COOKIE = 'connect_state';
export const CONNECT_STATE_TTL_SECONDS = 600;

// What these helpers read from Express: `protocol` honours X-Forwarded-Proto only from TRUSTED_PROXY.
export type StateRequest = {
  protocol: string;
  headers: { cookie?: string };
};

export type StateResponse = {
  cookie(
    name: string,
    value: string,
    options: {
      httpOnly: boolean;
      sameSite: 'lax';
      path: string;
      secure: boolean;
      maxAge: number;
    },
  ): unknown;
};

export function readConnectState(req: StateRequest): string | undefined {
  for (const pair of (req.headers.cookie ?? '').split(';')) {
    const eq = pair.indexOf('=');
    if (eq === -1 || pair.slice(0, eq).trim() !== CONNECT_STATE_COOKIE)
      continue;
    try {
      return decodeURIComponent(pair.slice(eq + 1).trim());
    } catch {
      // decodeURIComponent throws only URIError: a malformed value is a missing state.
      return undefined;
    }
  }
  return undefined;
}

export function setConnectState(
  req: StateRequest,
  res: StateResponse,
  state: string,
): void {
  writeCookie(req, res, state, CONNECT_STATE_TTL_SECONDS);
}

// Max-Age=0 rather than res.clearCookie, which sends an Expires date instead.
export function clearConnectState(req: StateRequest, res: StateResponse): void {
  writeCookie(req, res, '', 0);
}

function writeCookie(
  req: StateRequest,
  res: StateResponse,
  value: string,
  maxAgeSeconds: number,
): void {
  res.cookie(CONNECT_STATE_COOKIE, value, {
    httpOnly: true,
    // Lax: the callback is a top-level navigation from the provider.
    sameSite: 'lax',
    path: '/api/connections',
    // Over plain http a Secure cookie would never come back.
    secure: req.protocol === 'https',
    maxAge: maxAgeSeconds * 1000,
  });
}
