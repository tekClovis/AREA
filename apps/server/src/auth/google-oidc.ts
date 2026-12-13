import { createPublicKey, type JsonWebKey, verify } from 'node:crypto';

const TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 60 * 60 * 1000;

export type OidcDiscovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
};

export type OidcJwk = JsonWebKey & {
  kid?: string;
  alg?: string;
  use?: string;
};

export type GoogleClaims = {
  sub: string;
  email?: string;
  emailVerified: boolean;
};

export class OidcError extends Error {
  constructor(readonly code: string) {
    super(`OIDC error: ${code}`);
    this.name = 'OidcError';
  }
}

function decodeJwtPart<T>(segment: string): T {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
  } catch {
    throw new OidcError('invalid_id_token');
  }
}

// Every call to the provider: no redirect followed, bounded in time.
async function fetchJson<T>(
  url: string,
  errorPrefix: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new OidcError(`${errorPrefix}_status_${res.status}`);
  return (await res.json()) as T;
}

export class GoogleOidcClient {
  private discoveryCache: { value: OidcDiscovery; expiresAt: number } | null =
    null;
  private jwksCache: { keys: OidcJwk[]; expiresAt: number } | null = null;

  constructor(private readonly issuerBase: string) {}

  async discover(): Promise<OidcDiscovery> {
    if (this.discoveryCache && Date.now() < this.discoveryCache.expiresAt) {
      return this.discoveryCache.value;
    }
    const base = this.issuerBase.replace(/\/+$/, '');
    const doc = await fetchJson<Partial<OidcDiscovery>>(
      `${base}/.well-known/openid-configuration`,
      'discovery',
    );
    // OIDC Discovery §4.3: the document must name the issuer it was fetched from.
    if (
      doc.issuer !== base ||
      !doc.authorization_endpoint ||
      !doc.token_endpoint ||
      !doc.jwks_uri
    ) {
      throw new OidcError('invalid_discovery');
    }
    const value: OidcDiscovery = {
      issuer: base,
      authorization_endpoint: doc.authorization_endpoint,
      token_endpoint: doc.token_endpoint,
      jwks_uri: doc.jwks_uri,
    };
    this.discoveryCache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
    return value;
  }

  async buildAuthorizationUrl(params: {
    clientId: string;
    redirectUri: string;
    state: string;
    codeChallenge: string;
  }): Promise<string> {
    const { authorization_endpoint } = await this.discover();
    const url = new URL(authorization_endpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', params.clientId);
    url.searchParams.set('redirect_uri', params.redirectUri);
    url.searchParams.set('scope', 'openid email profile');
    // Never a silent login: a link to a flow someone else started shows the account picker (api.md §3).
    url.searchParams.set('prompt', 'select_account');
    url.searchParams.set('state', params.state);
    url.searchParams.set('code_challenge', params.codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return url.toString();
  }

  async exchangeAndVerify(params: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    code: string;
    codeVerifier: string;
  }): Promise<GoogleClaims> {
    const discovery = await this.discover();
    const body = await fetchJson<{ id_token?: unknown }>(
      discovery.token_endpoint,
      'token',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: params.code,
          redirect_uri: params.redirectUri,
          code_verifier: params.codeVerifier,
          client_id: params.clientId,
          client_secret: params.clientSecret,
        }),
      },
    );
    if (typeof body.id_token !== 'string' || body.id_token === '') {
      throw new OidcError('no_id_token');
    }
    return this.verifyIdToken(body.id_token, discovery, params.clientId);
  }

  private async verifyIdToken(
    token: string,
    discovery: OidcDiscovery,
    clientId: string,
  ): Promise<GoogleClaims> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new OidcError('invalid_id_token');
    const [rawHeader, rawPayload, rawSig] = parts as [string, string, string];
    const header = decodeJwtPart<{ alg?: string; kid?: string }>(rawHeader);
    const claims = decodeJwtPart<Record<string, unknown>>(rawPayload);

    if (header.alg !== 'RS256' && header.alg !== 'ES256') {
      throw new OidcError('unsupported_alg');
    }

    const jwk = await this.findKey(discovery.jwks_uri, header.kid, header.alg);
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    const algName = header.alg === 'RS256' ? 'RSA-SHA256' : 'SHA256';
    const options =
      header.alg === 'ES256'
        ? { key, dsaEncoding: 'ieee-p1363' as const }
        : key;
    const valid = verify(
      algName,
      Buffer.from(`${rawHeader}.${rawPayload}`, 'utf8'),
      options,
      Buffer.from(rawSig, 'base64url'),
    );
    if (!valid) throw new OidcError('invalid_signature');

    if (claims.iss !== discovery.issuer) throw new OidcError('invalid_issuer');
    const aud: unknown[] = Array.isArray(claims.aud)
      ? claims.aud
      : [claims.aud];
    if (!aud.includes(clientId)) throw new OidcError('invalid_audience');
    // OIDC Core §3.1.3.7: with several audiences, `azp` must name this client.
    if (
      (aud.length > 1 || claims.azp !== undefined) &&
      claims.azp !== clientId
    ) {
      throw new OidcError('invalid_azp');
    }
    if (
      typeof claims.exp !== 'number' ||
      claims.exp <= Math.floor(Date.now() / 1000)
    ) {
      throw new OidcError('expired_id_token');
    }
    if (typeof claims.sub !== 'string' || claims.sub === '') {
      throw new OidcError('missing_sub');
    }

    return {
      sub: claims.sub,
      ...(typeof claims.email === 'string' ? { email: claims.email } : {}),
      emailVerified: claims.email_verified === true,
    };
  }

  private async findKey(
    jwksUri: string,
    kid: string | undefined,
    alg: 'RS256' | 'ES256',
  ): Promise<OidcJwk> {
    const match = (keys: OidcJwk[]) =>
      keys.find(
        (k) =>
          (kid === undefined || k.kid === kid) &&
          (k.alg === undefined || k.alg === alg) &&
          (k.use === undefined || k.use === 'sig'),
      );

    // Refresh once in case the provider rotated keys.
    const found =
      match(await this.getJwks(jwksUri, false)) ??
      match(await this.getJwks(jwksUri, true));
    if (!found) throw new OidcError('unknown_signing_key');
    return found;
  }

  private async getJwks(jwksUri: string, force: boolean): Promise<OidcJwk[]> {
    if (!force && this.jwksCache && Date.now() < this.jwksCache.expiresAt) {
      return this.jwksCache.keys;
    }
    const body = await fetchJson<{ keys?: OidcJwk[] }>(jwksUri, 'jwks');
    if (!Array.isArray(body.keys)) throw new OidcError('invalid_jwks');
    this.jwksCache = { keys: body.keys, expiresAt: Date.now() + CACHE_TTL_MS };
    return body.keys;
  }
}
