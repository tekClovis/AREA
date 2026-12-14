import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeError } from '../config/safe-error';
import type { OAuth2Connect } from '../integrations/provider';
import {
  exchangeCode,
  OAuth2Error,
  refreshAccessToken,
  revokeToken,
} from './oauth2';

const connect: OAuth2Connect = {
  kind: 'oauth2',
  authorizationUrl: 'https://provider.example/authorize',
  tokenUrl: 'https://provider.example/token',
  scopes: [],
  clientIdEnv: 'X_CLIENT_ID',
  clientSecretEnv: 'X_CLIENT_SECRET',
};
const credentials = { clientId: 'id', clientSecret: 'secret' };

const answer = (body: string, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  );

const exchange = () =>
  exchangeCode(connect, credentials, 'https://app/cb', 'code', 'verifier');

describe('exchangeCode', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps only well-formed optional fields', async () => {
    answer(
      JSON.stringify({ access_token: 'a', refresh_token: '', expires_in: 0 }),
    );

    await expect(exchange()).resolves.toEqual({ accessToken: 'a' });
  });

  it.each([
    ['a refused status', '{}', 400, 'status_400'],
    ['a refused status with a non-JSON body', '<html>', 502, 'status_502'],
    [
      'a refusal naming its error',
      '{"error":"invalid_grant"}',
      400,
      'invalid_grant',
    ],
    [
      'a 200 naming its error',
      '{"error":"bad_verification_code"}',
      200,
      'bad_verification_code',
    ],
    [
      'an error that is not a code',
      '{"error":"bad code: abc123 "}',
      400,
      'status_400',
    ],
    ['a body that is not JSON', 'access_token=a', 200, 'invalid_json'],
    ['a JSON array', '[]', 200, 'not_an_object'],
    ['JSON null', 'null', 200, 'not_an_object'],
    ['an empty access token', '{"access_token":""}', 200, 'no_access_token'],
    ['an empty body', '', 200, 'no_access_token'],
  ])('refuses %s', async (_, body, status, code) => {
    answer(body, status);

    const error = await exchange().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(OAuth2Error);
    // safeError logs `code`, so an operator can tell the failures apart.
    expect(safeError(error)).toEqual({ name: 'OAuth2Error', code });
  });
});

describe('revokeToken', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts the token form-encoded and accepts an empty 200', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetch);

    await revokeToken('https://p/revoke', credentials, 't', 'access_token');

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://p/revoke');
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      token: 't',
      token_type_hint: 'access_token',
      client_id: 'id',
      client_secret: 'secret',
    });
  });
});

describe('refreshAccessToken', () => {
  afterEach(() => vi.unstubAllGlobals());

  const refresh = () => refreshAccessToken(connect, credentials, 'old-refresh');

  it('posts the refresh grant form-encoded to the token URL', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ access_token: 'new' }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);

    await refresh();

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://provider.example/token');
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      grant_type: 'refresh_token',
      refresh_token: 'old-refresh',
      client_id: 'id',
      client_secret: 'secret',
    });
  });

  it('returns a rotated refresh token and the new lifetime', async () => {
    answer(
      JSON.stringify({
        access_token: 'new',
        refresh_token: 'rotated',
        expires_in: 3600,
      }),
    );

    await expect(refresh()).resolves.toEqual({
      accessToken: 'new',
      refreshToken: 'rotated',
      expiresIn: 3600,
    });
  });

  it('returns no refresh token when the provider keeps the old one', async () => {
    answer(JSON.stringify({ access_token: 'new' }));

    await expect(refresh()).resolves.toEqual({ accessToken: 'new' });
  });

  it.each([
    ['a refused grant', '{"error":"invalid_grant"}', 400, 'invalid_grant'],
    [
      'a 200 naming its error',
      '{"error":"invalid_grant"}',
      200,
      'invalid_grant',
    ],
    ['a provider outage', '<html>', 503, 'status_503'],
  ])('refuses %s', async (_, body, status, code) => {
    answer(body, status);

    const error = await refresh().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(OAuth2Error);
    expect(safeError(error)).toEqual({ name: 'OAuth2Error', code });
  });
});
