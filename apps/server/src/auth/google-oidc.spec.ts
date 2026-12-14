import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GoogleOidcClient, OidcError } from './google-oidc';

const ISSUER = 'https://issuer.example';
const CLIENT_ID = 'client';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };

const b64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

function idToken(
  claims: Record<string, unknown>,
  header: Record<string, unknown> = { alg: 'RS256', kid: 'k1' },
): string {
  const signed = `${b64(header)}.${b64({
    iss: ISSUER,
    aud: CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 300,
    sub: 'sub-1',
    email: 'a@example.com',
    email_verified: true,
    ...claims,
  })}`;
  const sig = sign('RSA-SHA256', Buffer.from(signed), privateKey);
  return `${signed}.${sig.toString('base64url')}`;
}

// Serves discovery, JWKS and a token endpoint answering `token`; counts JWKS fetches.
function provider(token: string, issuer = ISSUER) {
  const jwksCalls = { count: 0 };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const json = (body: unknown) => new Response(JSON.stringify(body));
      if (url.endsWith('/.well-known/openid-configuration')) {
        return json({
          issuer,
          authorization_endpoint: `${ISSUER}/authorize`,
          token_endpoint: `${ISSUER}/token`,
          jwks_uri: `${ISSUER}/jwks`,
        });
      }
      if (url.endsWith('/jwks')) {
        jwksCalls.count += 1;
        return json({ keys: [jwk] });
      }
      return json({ id_token: token });
    }),
  );
  return jwksCalls;
}

const verify = () =>
  new GoogleOidcClient(ISSUER).exchangeAndVerify({
    clientId: CLIENT_ID,
    clientSecret: 'secret',
    redirectUri: 'https://app/cb',
    code: 'code',
    codeVerifier: 'verifier',
  });

describe('GoogleOidcClient.exchangeAndVerify', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns the claims of a valid token', async () => {
    provider(idToken({}));
    await expect(verify()).resolves.toEqual({
      sub: 'sub-1',
      email: 'a@example.com',
      emailVerified: true,
    });
  });

  it('accepts several audiences when azp names this client', async () => {
    provider(idToken({ aud: [CLIENT_ID, 'other'], azp: CLIENT_ID }));
    await expect(verify()).resolves.toMatchObject({ sub: 'sub-1' });
  });

  it.each([
    ['another issuer', { iss: 'https://evil.example' }, 'invalid_issuer'],
    ['another audience', { aud: 'other' }, 'invalid_audience'],
    ['several audiences, no azp', { aud: [CLIENT_ID, 'x'] }, 'invalid_azp'],
    ['an azp for another client', { azp: 'other' }, 'invalid_azp'],
    ['an expired token', { exp: 1 }, 'expired_id_token'],
    ['no sub', { sub: '' }, 'missing_sub'],
  ])('refuses %s', async (_, claims, code) => {
    provider(idToken(claims));
    await expect(verify()).rejects.toEqual(new OidcError(code));
  });

  it('refuses alg none', async () => {
    const [, payload] = idToken({}).split('.');
    provider(`${b64({ alg: 'none' })}.${payload}.`);
    await expect(verify()).rejects.toEqual(new OidcError('unsupported_alg'));
  });

  it('refuses a token signed for another payload', async () => {
    const [header, , sig] = idToken({}).split('.');
    provider(`${header}.${b64({ sub: 'attacker' })}.${sig}`);
    await expect(verify()).rejects.toEqual(new OidcError('invalid_signature'));
  });

  it('refetches the JWKS once for an unknown kid, then refuses', async () => {
    const jwksCalls = provider(idToken({}, { alg: 'RS256', kid: 'rotated' }));
    await expect(verify()).rejects.toEqual(
      new OidcError('unknown_signing_key'),
    );
    expect(jwksCalls.count).toBe(2);
  });

  it('refuses a discovery document naming another issuer', async () => {
    provider(idToken({}), 'https://evil.example');
    await expect(verify()).rejects.toEqual(new OidcError('invalid_discovery'));
  });
});
