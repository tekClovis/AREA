import { ProblemException } from '../openapi/problem.schemas';
import {
  type CookieRequest,
  type CookieResponse,
  readCookie,
  writeCookie,
} from './cookies';

// Login, refresh and logout share this, so the channel always comes from Origin, never
// from the body (docs/architecture/api.md §3).
export type Channel = 'web' | 'mobile';

export const REFRESH_COOKIE = 'refresh_token';
export const REFRESH_TTL_SECONDS = 2_592_000; // 30 days

export type ChannelRequest = CookieRequest & {
  headers: { host?: string; origin?: string; 'x-area-client'?: string };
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
  return channel === 'mobile'
    ? body?.refreshToken
    : readCookie(req, REFRESH_COOKIE);
}

export function setRefreshCookie(
  req: ChannelRequest,
  res: CookieResponse,
  token: string,
): void {
  writeRefreshCookie(req, res, token, REFRESH_TTL_SECONDS);
}

export function clearRefreshCookie(
  req: ChannelRequest,
  res: CookieResponse,
): void {
  writeRefreshCookie(req, res, '', 0);
}

function writeRefreshCookie(
  req: ChannelRequest,
  res: CookieResponse,
  value: string,
  maxAgeSeconds: number,
): void {
  writeCookie(req, res, REFRESH_COOKIE, value, {
    path: '/api/auth',
    sameSite: 'strict',
    maxAgeSeconds,
  });
}
