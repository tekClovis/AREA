import { ProblemException } from '../openapi/problem.schemas';

// Login, refresh and logout share this, so the channel always comes from Origin, never
// from the body (docs/architecture/api.md §3).
export type Channel = 'web' | 'mobile';

export const REFRESH_COOKIE = 'refresh_token';
export const REFRESH_TTL_SECONDS = 2_592_000; // 30 days

// What these helpers read from Express: `protocol` honours X-Forwarded-Proto only from TRUSTED_PROXY.
export type ChannelRequest = {
  protocol: string;
  headers: {
    host?: string;
    origin?: string;
    cookie?: string;
    'x-area-client'?: string;
  };
};

export type CookieResponse = {
  cookie(
    name: string,
    value: string,
    options: {
      httpOnly: boolean;
      sameSite: 'strict';
      path: string;
      secure: boolean;
      maxAge: number;
    },
  ): unknown;
};

export function resolveChannel(req: ChannelRequest): Channel {
  const { origin, host } = req.headers;
  if (origin === undefined) {
    // A browser that omits Origin still sends the marker: refuse, never answer in the body.
    if (req.headers['x-area-client'] === 'web') {
      throw new ProblemException('forbidden-origin');
    }
    return 'mobile';
  }
  if (origin === `${req.protocol}://${host}`) return 'web';
  throw new ProblemException('forbidden-origin');
}

// Each channel has one source; a token elsewhere counts as missing.
export function readRefreshToken(
  req: ChannelRequest,
  channel: Channel,
  body: { refreshToken?: string } | undefined,
): string | undefined {
  if (channel === 'mobile') return body?.refreshToken;
  for (const pair of (req.headers.cookie ?? '').split(';')) {
    const eq = pair.indexOf('=');
    if (eq === -1 || pair.slice(0, eq).trim() !== REFRESH_COOKIE) continue;
    try {
      return decodeURIComponent(pair.slice(eq + 1).trim());
    } catch {
      // decodeURIComponent throws only URIError: a malformed value is a missing token.
      return undefined;
    }
  }
  return undefined;
}

export function setRefreshCookie(
  req: ChannelRequest,
  res: CookieResponse,
  token: string,
): void {
  writeCookie(req, res, token, REFRESH_TTL_SECONDS);
}

// Max-Age=0 rather than res.clearCookie, which sends an Expires date instead.
export function clearRefreshCookie(
  req: ChannelRequest,
  res: CookieResponse,
): void {
  writeCookie(req, res, '', 0);
}

function writeCookie(
  req: ChannelRequest,
  res: CookieResponse,
  value: string,
  maxAgeSeconds: number,
): void {
  res.cookie(REFRESH_COOKIE, value, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/api/auth',
    // Over plain http a Secure cookie would never come back.
    secure: req.protocol === 'https',
    maxAge: maxAgeSeconds * 1000,
  });
}
