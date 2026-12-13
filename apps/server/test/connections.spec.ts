import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { TokenCipher, parseKeyring } from '../src/crypto/token-cipher';
import type { Provider } from '../src/integrations/provider';
import { request } from './contract';
import { signJwt } from './jwt';
import { startPostgres } from './postgres';

const WEB_URL = 'http://localhost:8081';
const REDIRECT_URI = `${WEB_URL}/api/connections/acme/callback`;
const sha256 = (value: string) => createHash('sha256').update(value).digest();

type TokenRequest = Record<string, string>;

// A minimal OAuth2 server: /token swaps `good-code` for tokens, /revoke records what it gets.
function fakeProvider() {
  const tokenRequests: TokenRequest[] = [];
  const revoked: TokenRequest[] = [];
  let revokeStatus = 200;
  let tokens: Record<string, unknown> = {
    access_token: 'access-1',
    refresh_token: 'refresh-1',
    expires_in: 3600,
    token_type: 'bearer',
  };
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    req.on('end', () => {
      const form = Object.fromEntries(new URLSearchParams(raw));
      if (req.url === '/token') {
        tokenRequests.push(form);
        res.setHeader('Content-Type', 'application/json');
        // GitHub-style: a bad code still answers 200, with an error body.
        res.end(
          JSON.stringify(
            form.code === 'good-code'
              ? tokens
              : { error: 'bad_verification_code' },
          ),
        );
        return;
      }
      if (req.url === '/revoke') {
        revoked.push(form);
        res.statusCode = revokeStatus;
        res.end();
        return;
      }
      res.statusCode = 404;
      res.end();
    });
  });
  return {
    server,
    tokenRequests,
    revoked,
    setRevokeStatus: (status: number) => (revokeStatus = status),
    setTokens: (next: Record<string, unknown>) => (tokens = next),
  };
}

describe('connections api', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let app: NestExpressApplication;
  const provider = fakeProvider();
  let base: string;
  const cipher = new TokenCipher(
    parseKeyring(
      process.env.TOKEN_ENCRYPTION_KEYS!,
      process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID!,
    ),
  );

  beforeAll(async () => {
    await new Promise<void>((resolve) =>
      provider.server.listen(0, '127.0.0.1', resolve),
    );
    base = `http://127.0.0.1:${(provider.server.address() as AddressInfo).port}`;
    const acme: Provider = {
      id: 'acme',
      connect: {
        kind: 'oauth2',
        authorizationUrl: `${base}/authorize?prompt=consent`,
        tokenUrl: `${base}/token`,
        revocationUrl: `${base}/revoke`,
        scopes: ['read', 'write'],
        clientIdEnv: 'ACME_CLIENT_ID',
        clientSecretEnv: 'ACME_CLIENT_SECRET',
      },
      nodes: [],
    };
    const plain = {
      id: 'plain',
      connect: {
        kind: 'oauth2',
        authorizationUrl: `${base}/authorize`,
        tokenUrl: `${base}/token`,
        scopes: [],
        clientIdEnv: 'PLAIN_CLIENT_ID',
        clientSecretEnv: 'PLAIN_CLIENT_SECRET',
      },
      nodes: [],
    } satisfies Provider;

    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    // ConfigModule validates when evaluated: stub first, then import fresh.
    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', WEB_URL);
    vi.stubEnv('ACME_CLIENT_ID', 'acme-id');
    vi.stubEnv('ACME_CLIENT_SECRET', 'acme-secret');
    vi.stubEnv('PLAIN_CLIENT_ID', 'plain-id');
    vi.stubEnv('PLAIN_CLIENT_SECRET', 'plain-secret');
    vi.resetModules();
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.js');
    const { PROVIDERS } =
      await import('../src/connections/connections.service.js');
    const { CATALOG } = await import('../src/catalog/catalog.controller.js');
    const unset: Provider = {
      id: 'unset',
      connect: { ...plain.connect, clientIdEnv: 'UNSET_CLIENT_ID' },
      nodes: [],
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PROVIDERS)
      .useValue([acme, plain, unset])
      // The fake providers have no translations; the catalogue is not under test here.
      .overrideProvider(CATALOG)
      .useValue({ version: 1, services: [] })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bufferLogs: true,
    });
    configureApp(app);
    await app.init();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await stopPostgres?.();
    await new Promise((resolve) => provider.server.close(resolve));
    vi.unstubAllEnvs();
  }, 120_000);

  beforeEach(() => {
    provider.setRevokeStatus(200);
    provider.setTokens({
      access_token: 'access-1',
      refresh_token: 'refresh-1',
      expires_in: 3600,
      token_type: 'bearer',
    });
  });

  async function newUser(): Promise<{ id: string; bearer: string }> {
    const id = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [id, `${id}@example.org`],
    );
    const now = Math.floor(Date.now() / 1000);
    const jwt = signJwt(
      { sub: id, iat: now, exp: now + 900 },
      process.env.JWT_SECRET!,
    );
    return { id, bearer: `Bearer ${jwt}` };
  }

  const http = () => request(app.getHttpServer());

  const start = (bearer: string, name = 'acme') =>
    http().post(`/api/connections/${name}/start`).set('Authorization', bearer);

  // Starts a flow and returns its state as the provider would send it back.
  async function started(bearer: string): Promise<string> {
    const res = await start(bearer);
    expect(res.status).toBe(200);
    return new URL(res.body.url).searchParams.get('state')!;
  }

  const callback = (
    query: Record<string, string>,
    cookieState: string | undefined,
    name = 'acme',
  ) => {
    const req = http().get(
      `/api/connections/${name}/callback?${new URLSearchParams(query)}`,
    );
    if (cookieState !== undefined) {
      req.set('Cookie', `connect_state=${cookieState}`);
    }
    return req;
  };

  const connection = async (userId: string) =>
    (
      await pool.query('SELECT * FROM service_connection WHERE user_id = $1', [
        userId,
      ])
    ).rows[0];

  it('lists every provider, none connected', async () => {
    const { bearer } = await newUser();

    const res = await http()
      .get('/api/connections')
      .set('Authorization', bearer);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { provider: 'acme', connected: false, needsReauth: false },
      { provider: 'plain', connected: false, needsReauth: false },
      { provider: 'unset', connected: false, needsReauth: false },
    ]);
  });

  it('refuses every route but the callback without an access token', async () => {
    expect((await http().get('/api/connections')).status).toBe(401);
    expect((await http().post('/api/connections/acme/start')).status).toBe(401);
    expect((await http().delete('/api/connections/acme')).status).toBe(401);
  });

  it('starts a PKCE flow and binds its state to the browser', async () => {
    const { id, bearer } = await newUser();

    const res = await start(bearer);

    expect(res.status).toBe(200);
    const url = new URL(res.body.url);
    expect(`${url.origin}${url.pathname}`).toBe(`${base}/authorize`);
    const params = Object.fromEntries(url.searchParams);
    expect(params).toEqual({
      prompt: 'consent',
      response_type: 'code',
      client_id: 'acme-id',
      redirect_uri: REDIRECT_URI,
      scope: 'read write',
      state: expect.stringMatching(/^[\w-]{43}$/),
      code_challenge: expect.stringMatching(/^[\w-]{43}$/),
      code_challenge_method: 'S256',
    });
    expect(res.headers['set-cookie']).toEqual([
      expect.stringMatching(
        new RegExp(
          `^connect_state=${params.state}; Max-Age=600; Path=/api/connections; Expires=[^;]+; HttpOnly; SameSite=Lax$`,
        ),
      ),
    ]);
    // Only the hash of the state is stored; the verifier matches the challenge.
    const { rows } = await pool.query(
      'SELECT * FROM oauth_state WHERE user_id = $1',
      [id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      state_hash: sha256(params.state!),
      purpose: 'connect',
      provider: 'acme',
      client: 'web',
    });
    expect(
      createHash('sha256').update(rows[0].code_verifier).digest('base64url'),
    ).toBe(params.code_challenge);
  });

  it('omits the scope when the provider asks for none', async () => {
    const { bearer } = await newUser();

    const res = await start(bearer, 'plain');

    expect(new URL(res.body.url).searchParams.has('scope')).toBe(false);
  });

  it('answers 404 for an unknown provider', async () => {
    const { bearer } = await newUser();

    const res = await start(bearer, 'nope');

    expect(res.status).toBe(404);
    expect(res.body.type).toBe('/errors/not-found');
    expect((await callback({ state: 'x' }, 'x', 'nope')).status).toBe(404);
  });

  it('stores the tokens encrypted and redirects to the services page', async () => {
    const { id, bearer } = await newUser();
    const state = await started(bearer);

    const res = await callback({ state, code: 'good-code' }, state);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`${WEB_URL}/services`);
    expect(res.text).toBe('');
    expect(res.headers['set-cookie']?.[0]).toMatch(
      /^connect_state=; Max-Age=0; Path=\/api\/connections;/,
    );
    // The exchange sent the verifier and the same redirect URI.
    const sent = provider.tokenRequests.at(-1)!;
    expect(sent).toMatchObject({
      grant_type: 'authorization_code',
      code: 'good-code',
      redirect_uri: REDIRECT_URI,
      client_id: 'acme-id',
      client_secret: 'acme-secret',
    });
    const { rows: states } = await pool.query(
      'SELECT 1 FROM oauth_state WHERE user_id = $1',
      [id],
    );
    expect(states).toHaveLength(0);

    const row = await connection(id);
    expect(row.provider).toBe('acme');
    expect(row.needs_reauth).toBe(false);
    expect(row.access_token_enc.includes('access-1')).toBe(false);
    expect(cipher.decrypt(row.access_token_enc)).toBe('access-1');
    expect(cipher.decrypt(row.refresh_token_enc)).toBe('refresh-1');
    const left = row.access_expires_at.getTime() - Date.now();
    expect(left).toBeGreaterThan(3500_000);
    expect(left).toBeLessThanOrEqual(3600_000);

    const list = await http()
      .get('/api/connections')
      .set('Authorization', bearer);
    expect(list.body[0]).toEqual({
      provider: 'acme',
      connected: true,
      needsReauth: false,
    });
  });

  it('sends a verifier whose S256 is the challenge it started with', async () => {
    const { bearer } = await newUser();
    const res = await start(bearer);
    const url = new URL(res.body.url);
    const state = url.searchParams.get('state')!;

    await callback({ state, code: 'good-code' }, state);

    const verifier = provider.tokenRequests.at(-1)!.code_verifier!;
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(
      url.searchParams.get('code_challenge'),
    );
  });

  it('updates a reconnected service in place and clears needs_reauth', async () => {
    const { id, bearer } = await newUser();
    let state = await started(bearer);
    await callback({ state, code: 'good-code' }, state);
    const first = await connection(id);
    await pool.query(
      'UPDATE service_connection SET needs_reauth = true WHERE id = $1',
      [first.id],
    );
    provider.setTokens({ access_token: 'access-2', token_type: 'bearer' });

    state = await started(bearer);
    const res = await callback({ state, code: 'good-code' }, state);

    expect(res.headers.location).toBe(`${WEB_URL}/services`);
    const second = await connection(id);
    expect(second.id).toBe(first.id);
    expect(second.needs_reauth).toBe(false);
    expect(cipher.decrypt(second.access_token_enc)).toBe('access-2');
    // A provider without refresh token or expiry leaves both empty.
    expect(second.refresh_token_enc).toBeNull();
    expect(second.access_expires_at).toBeNull();
  });

  type Attempt = (state: string) => {
    query: Record<string, string>;
    cookie: string | undefined;
  };
  it.each<[string, Attempt]>([
    [
      'no cookie',
      (state) => ({ query: { state, code: 'good-code' }, cookie: undefined }),
    ],
    [
      "another browser's cookie",
      (state) => ({ query: { state, code: 'good-code' }, cookie: 'other' }),
    ],
    ['no state', (state) => ({ query: { code: 'good-code' }, cookie: state })],
  ])('refuses %s with ?error=invalid-state', async (_, attempt) => {
    const { id, bearer } = await newUser();
    const state = await started(bearer);
    const { query, cookie } = attempt(state);

    const res = await callback(query, cookie);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(
      `${WEB_URL}/services?error=invalid-state`,
    );
    expect(await connection(id)).toBeUndefined();
  });

  it('uses a state once', async () => {
    const { bearer } = await newUser();
    const state = await started(bearer);
    await callback({ state, code: 'good-code' }, state);

    const res = await callback({ state, code: 'good-code' }, state);

    expect(res.headers.location).toBe(
      `${WEB_URL}/services?error=invalid-state`,
    );
  });

  it('refuses an expired state', async () => {
    const { id, bearer } = await newUser();
    const state = await started(bearer);
    await pool.query(
      "UPDATE oauth_state SET expires_at = now() - interval '1 second' WHERE user_id = $1",
      [id],
    );

    const res = await callback({ state, code: 'good-code' }, state);

    expect(res.headers.location).toBe(
      `${WEB_URL}/services?error=invalid-state`,
    );
  });

  it("refuses another provider's state", async () => {
    const { bearer } = await newUser();
    const state = await started(bearer);

    const res = await callback({ state, code: 'good-code' }, state, 'plain');

    expect(res.headers.location).toBe(
      `${WEB_URL}/services?error=invalid-state`,
    );
  });

  it.each([
    [{ error: 'access_denied' }, 'access-denied'],
    [{ error: 'server_error' }, 'provider-error'],
    [{}, 'provider-error'],
    [{ code: 'bad-code' }, 'provider-error'],
  ])('maps %o to ?error=%s', async (extra, key) => {
    const { id, bearer } = await newUser();
    const state = await started(bearer);

    const res = await callback({ state, ...extra }, state);

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`${WEB_URL}/services?error=${key}`);
    expect(await connection(id)).toBeUndefined();
  });

  it('disconnects, revoking the refresh token at the provider', async () => {
    const { id, bearer } = await newUser();
    const state = await started(bearer);
    await callback({ state, code: 'good-code' }, state);

    const res = await http()
      .delete('/api/connections/acme')
      .set('Authorization', bearer);

    expect(res.status).toBe(204);
    expect(await connection(id)).toBeUndefined();
    expect(provider.revoked.at(-1)).toEqual({
      token: 'refresh-1',
      token_type_hint: 'refresh_token',
      client_id: 'acme-id',
      client_secret: 'acme-secret',
    });
    const again = await http()
      .delete('/api/connections/acme')
      .set('Authorization', bearer);
    expect(again.status).toBe(404);
    expect(again.body.type).toBe('/errors/not-found');
  });

  it('revokes the access token when there is no refresh token', async () => {
    const { bearer } = await newUser();
    provider.setTokens({ access_token: 'access-only', token_type: 'bearer' });
    const state = await started(bearer);
    await callback({ state, code: 'good-code' }, state);

    await http().delete('/api/connections/acme').set('Authorization', bearer);

    expect(provider.revoked.at(-1)).toMatchObject({
      token: 'access-only',
      token_type_hint: 'access_token',
    });
  });

  it('disconnects even when the provider refuses the revocation', async () => {
    const { id, bearer } = await newUser();
    const state = await started(bearer);
    await callback({ state, code: 'good-code' }, state);
    provider.setRevokeStatus(500);

    const res = await http()
      .delete('/api/connections/acme')
      .set('Authorization', bearer);

    expect(res.status).toBe(204);
    expect(await connection(id)).toBeUndefined();
  });

  it("never touches another user's connection", async () => {
    const owner = await newUser();
    const other = await newUser();
    const state = await started(owner.bearer);
    await callback({ state, code: 'good-code' }, state);

    const res = await http()
      .delete('/api/connections/acme')
      .set('Authorization', other.bearer);

    expect(res.status).toBe(404);
    expect(await connection(owner.id)).toBeDefined();
    const list = await http()
      .get('/api/connections')
      .set('Authorization', other.bearer);
    expect(list.body[0].connected).toBe(false);
  });

  it('fails with 500 when the provider has no credentials configured', async () => {
    const { bearer } = await newUser();

    // No route declares a 500 (api.md §4), so the contract check is off here.
    const res = await request(app.getHttpServer(), () => {})
      .post('/api/connections/unset/start')
      .set('Authorization', bearer);

    expect(res.status).toBe(500);
    expect(res.body.type).toBe('/errors/internal');
  });
});
