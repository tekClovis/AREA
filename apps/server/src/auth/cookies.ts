// What these helpers read from Express: `protocol` honours X-Forwarded-Proto only from TRUSTED_PROXY.
export type CookieRequest = {
  protocol: string;
  headers: { cookie?: string };
};

export type CookieOptions = {
  httpOnly: boolean;
  sameSite: 'strict' | 'lax';
  path: string;
  secure: boolean;
  maxAge: number;
};

export type CookieResponse = {
  cookie(name: string, value: string, options: CookieOptions): unknown;
};

export function readCookie(
  req: CookieRequest,
  name: string,
): string | undefined {
  for (const pair of (req.headers.cookie ?? '').split(';')) {
    const eq = pair.indexOf('=');
    if (eq === -1 || pair.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(pair.slice(eq + 1).trim());
    } catch {
      // decodeURIComponent throws only URIError: a malformed value is a missing cookie.
      return undefined;
    }
  }
  return undefined;
}

// Max-Age=0 to clear, rather than res.clearCookie, which sends an Expires date instead.
export function writeCookie(
  req: CookieRequest,
  res: CookieResponse,
  name: string,
  value: string,
  scope: { path: string; sameSite: 'strict' | 'lax'; maxAgeSeconds: number },
): void {
  res.cookie(name, value, {
    httpOnly: true,
    sameSite: scope.sameSite,
    path: scope.path,
    // Over plain http a Secure cookie would never come back.
    secure: req.protocol === 'https',
    maxAge: scope.maxAgeSeconds * 1000,
  });
}
