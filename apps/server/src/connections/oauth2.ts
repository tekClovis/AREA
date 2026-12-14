import { createHash, randomBytes } from 'node:crypto';
import type { OAuth2Connect } from '../integrations/provider';

// A provider that hangs must not hold the callback open.
const TIMEOUT_MS = 10_000;

export type ClientCredentials = { clientId: string; clientSecret: string };

export type TokenSet = {
  accessToken: string;
  refreshToken?: string;
  // Seconds, when the provider says.
  expiresIn?: number;
};

// The provider refused or answered off-spec. Carries no response body (it may echo the
// code), only `code`, which safeError logs: the provider's RFC 6749 §5.2 `error`
// (e.g. invalid_grant, which the token refresh acts on) or one of ours: status_<n>, no_access_token,
// invalid_json, not_an_object.
export class OAuth2Error extends Error {
  constructor(readonly code: string) {
    super(`OAuth2 provider error: ${code}`);
    this.name = 'OAuth2Error';
  }
}

// RFC 6749 §5.2 error codes are short ASCII words; anything else is not logged.
const ERROR_CODE = /^[\w.-]{1,64}$/;

function providerError(body: unknown): string | undefined {
  const error = (body as { error?: unknown } | undefined)?.error;
  return typeof error === 'string' && ERROR_CODE.test(error)
    ? error
    : undefined;
}

// RFC 7636 S256: the challenge a verifier must match.
export function s256(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

// RFC 7636: 32 random bytes as the verifier, its SHA-256 as the S256 challenge.
export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: s256(verifier) };
}

export function buildAuthorizationUrl(
  connect: OAuth2Connect,
  clientId: string,
  redirectUri: string,
  state: string,
  codeChallenge: string,
): string {
  const url = new URL(connect.authorizationUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  if (connect.scopes.length > 0) {
    url.searchParams.set('scope', connect.scopes.join(' '));
  }
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

// GitHub answers 200 with { error } on a bad code or token: the access token is the only proof.
function tokenSet(body: Record<string, unknown>): TokenSet {
  const { access_token, refresh_token, expires_in } = body;
  if (typeof access_token !== 'string' || access_token === '') {
    throw new OAuth2Error(providerError(body) ?? 'no_access_token');
  }
  return {
    accessToken: access_token,
    ...(typeof refresh_token === 'string' && refresh_token !== ''
      ? { refreshToken: refresh_token }
      : {}),
    ...(typeof expires_in === 'number' && expires_in > 0
      ? { expiresIn: expires_in }
      : {}),
  };
}

// RFC 6749 §4.1.3, client_secret_post: GitHub, Todoist and Google all accept it.
export async function exchangeCode(
  connect: OAuth2Connect,
  credentials: ClientCredentials,
  redirectUri: string,
  code: string,
  codeVerifier: string,
): Promise<TokenSet> {
  return tokenSet(
    await post(connect.tokenUrl, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
    }),
  );
}

// RFC 6749 §6. A refused refresh token is an OAuth2Error whose `code` is `invalid_grant`
// (GitHub: `bad_refresh_token`).
// `refreshToken` in the result is a rotated one; without it the old one stays valid.
export async function refreshAccessToken(
  connect: OAuth2Connect,
  credentials: ClientCredentials,
  refreshToken: string,
): Promise<TokenSet> {
  return tokenSet(
    await post(connect.tokenUrl, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
    }),
  );
}

// RFC 7009. The caller decides what a failure means: disconnecting goes on regardless.
export async function revokeToken(
  revocationUrl: string,
  credentials: ClientCredentials,
  token: string,
  tokenTypeHint: 'access_token' | 'refresh_token',
): Promise<void> {
  await post(revocationUrl, {
    token,
    token_type_hint: tokenTypeHint,
    client_id: credentials.clientId,
    client_secret: credentials.clientSecret,
  });
}

async function post(
  url: string,
  form: Record<string, string>,
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      // GitHub answers form-encoded unless asked for JSON.
      Accept: 'application/json',
    },
    body: new URLSearchParams(form),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  let parsed: unknown;
  try {
    // RFC 7009 §2.2: a revocation answers 200 with an empty body.
    parsed = text === '' ? {} : JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  // RFC 6749 §5.2: a refusal is a 400 whose body names the error.
  if (!res.ok) {
    throw new OAuth2Error(providerError(parsed) ?? `status_${res.status}`);
  }
  if (parsed === undefined) throw new OAuth2Error('invalid_json');
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new OAuth2Error('not_an_object');
  }
  return parsed as Record<string, unknown>;
}
