import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
} from 'node:crypto';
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
import { request } from './contract';
import { fakeBoss } from './fake-boss';
import { signJwt } from './jwt';
import { startPostgres } from './postgres';

const WEB_URL = 'http://localhost:8081';
const CLIENT_ID = 'google-client-id';
const REDIRECT_WEB = `${WEB_URL}/api/auth/google/callback`;
const REDIRECT_MOBILE = 'http://localhost:8080/api/auth/google/callback';

function fakeGoogleOidc() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = {
    ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
    kid: 'key-1',
    alg: 'RS256',
    use: 'sig',
  };

  let base = '';
  let nextClaims: Record<string, unknown> = {};
  let tamperSignature = false;
  let lastRedirectUri: string | undefined;

  const signIdToken = (claims: Record<string, unknown>) => {
    const header = Buffer.from(
      JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'key-1' }),
    ).toString('base64url');
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const sig = sign(
      'RSA-SHA256',
      Buffer.from(`${header}.${payload}`, 'utf8'),
      privateKey,
    );
    if (tamperSignature) sig[0] = (sig[0] ?? 0) ^ 0xff;
    return `${header}.${payload}.${sig.toString('base64url')}`;
  };

  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/.well-known/openid-configuration') {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          issuer: base,
          authorization_endpoint: `${base}/authorize`,
          token_endpoint: `${base}/token`,
          jwks_uri: `${base}/jwks`,
        }),
      );
      return;
    }
    if (url.pathname === '/jwks') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    if (url.pathname === '/token' && req.method === 'POST') {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => {
        const form = Object.fromEntries(new URLSearchParams(raw));
        lastRedirectUri = form.redirect_uri;
        res.setHeader('Content-Type', 'application/json');
        if (form.code !== 'good-code') {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'invalid_grant' }));
          return;
        }
        const idToken = signIdToken({
          iss: base,
          aud: CLIENT_ID,
          exp: Math.floor(Date.now() / 1000) + 300,
          sub: 'google-sub-1',
          email: 'alice@example.com',
          email_verified: true,
          ...nextClaims,
        });
        res.end(
          JSON.stringify({
            access_token: 'ga-access',
            token_type: 'Bearer',
            id_token: idToken,
          }),
        );
      });
      return;
    }
    res.statusCode = 404;
    res.end();
  });

  return {
    server,
    setBase: (b: string) => (base = b),
    setClaims: (c: Record<string, unknown>) => (nextClaims = c),
    setTamperSignature: (t: boolean) => (tamperSignature = t),
    lastRedirectUri: () => lastRedirectUri,
  };
}

function cookiePair(res: { headers: Record<string, unknown> }, name: string) {
  const setCookie = res.headers['set-cookie'] as string[] | undefined;
  const line = setCookie?.find((c) => c.startsWith(`${name}=`));
  return line?.split(';')[0];
}

describe('google oidc login', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let app: NestExpressApplication;
  const oidc = fakeGoogleOidc();
  let oidcBase: string;

  beforeAll(async () => {
    await new Promise<void>((resolve) =>
      oidc.server.listen(0, '127.0.0.1', resolve),
    );
    oidcBase = `http://127.0.0.1:${(oidc.server.address() as AddressInfo).port}`;
    oidc.setBase(oidcBase);

    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });

    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', WEB_URL);
    vi.stubEnv('GOOGLE_CLIENT_ID', CLIENT_ID);
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'google-client-secret');
    vi.stubEnv('GOOGLE_REDIRECT_URI_WEB', REDIRECT_WEB);
    vi.stubEnv('GOOGLE_REDIRECT_URI_MOBILE', REDIRECT_MOBILE);
    vi.stubEnv('GOOGLE_OIDC_ISSUER', oidcBase);
    vi.resetModules();

    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.js');
    const { PG_BOSS } = await import('../src/boss/boss.constants.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PG_BOSS)
      .useValue(fakeBoss())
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
    await new Promise<void>((resolve) => oidc.server.close(() => resolve()));
    vi.unstubAllEnvs();
  }, 120_000);

  beforeEach(async () => {
    await pool.query('TRUNCATE users, oauth_state CASCADE');
    oidc.setClaims({});
    oidc.setTamperSignature(false);
  });

  async function start(query = 'client=web') {
    const res = await request(app.getHttpServer())
      .get(`/api/auth/google?${query}`)
      .expect(302);
    const location = new URL(res.headers.location as string);
    return {
      state: location.searchParams.get('state')!,
      cookie: cookiePair(res, 'login_state')!,
      location,
    };
  }

  function callback(
    flow: { state: string; cookie: string },
    query = 'code=good-code',
  ) {
    return request(app.getHttpServer())
      .get(`/api/auth/google/callback?state=${flow.state}&${query}`)
      .set('Cookie', flow.cookie)
      .expect(302);
  }

  it('validates client and codeChallenge query params', async () => {
    await request(app.getHttpServer())
      .get('/api/auth/google?client=mobile')
      .expect(400);

    await request(app.getHttpServer())
      .get(`/api/auth/google?client=web&codeChallenge=${'a'.repeat(43)}`)
      .expect(400);
  });

  it('logs in on web by creating a confirmed Google-only user and setting refresh cookie', async () => {
    const flow = await start();
    const { location } = flow;
    expect(location.origin + location.pathname).toBe(`${oidcBase}/authorize`);
    expect(location.searchParams.get('scope')).toBe('openid email profile');
    expect(location.searchParams.get('prompt')).toBe('select_account');
    expect(location.searchParams.get('redirect_uri')).toBe(REDIRECT_WEB);

    const cb = await callback(flow);

    expect(cb.headers.location).toBe(`${WEB_URL}/`);
    expect(cookiePair(cb, 'refresh_token')).toBeDefined();
    expect(oidc.lastRedirectUri()).toBe(REDIRECT_WEB);

    const { rows } = await pool.query<{
      password_hash: string | null;
      email_verified_at: Date | null;
    }>('SELECT password_hash, email_verified_at FROM users WHERE email = $1', [
      'alice@example.com',
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.password_hash).toBeNull();
    expect(rows[0]!.email_verified_at).not.toBeNull();
  });

  it('matches returning users by (provider, sub) even if email changed', async () => {
    await callback(await start());

    oidc.setClaims({ email: 'new-alice@example.com' });
    await callback(await start());

    const { rows } = await pool.query('SELECT id FROM users');
    expect(rows).toHaveLength(1);
  });

  it('confirms an unconfirmed matching user, clears password_hash, and deletes confirmation rows', async () => {
    const userId = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, password_hash, email_verified_at) VALUES ($1, $2, $3, NULL)',
      [userId, 'Alice@example.com', 'argon2-hash'],
    );
    await pool.query(
      "INSERT INTO email_confirmation (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
      [randomBytes(32), userId],
    );

    const cb = await callback(await start());
    expect(cb.headers.location).toBe(`${WEB_URL}/`);

    const userRow = await pool.query<{
      password_hash: string | null;
      email_verified_at: Date | null;
    }>('SELECT password_hash, email_verified_at FROM users WHERE id = $1', [
      userId,
    ]);
    expect(userRow.rows[0]!.password_hash).toBeNull();
    expect(userRow.rows[0]!.email_verified_at).not.toBeNull();

    const confRows = await pool.query(
      'SELECT 1 FROM email_confirmation WHERE user_id = $1',
      [userId],
    );
    expect(confRows.rows).toHaveLength(0);
  });

  it('refuses a second Google account for a user already linked to one', async () => {
    await callback(await start());

    oidc.setClaims({ sub: 'google-sub-2' });
    const cb = await callback(await start());

    expect(cb.headers.location).toBe(`${WEB_URL}/sign-in?error=provider-error`);
    const { rows } = await pool.query('SELECT subject FROM user_identity');
    expect(rows).toEqual([{ subject: 'google-sub-1' }]);
  });

  it('refuses email_verified=false without creating or linking a user', async () => {
    oidc.setClaims({ email_verified: false });
    const cb = await callback(await start());

    expect(cb.headers.location).toBe(
      `${WEB_URL}/sign-in?error=email-not-verified`,
    );
    const { rows } = await pool.query('SELECT 1 FROM users');
    expect(rows).toHaveLength(0);
  });

  it('handles invalid state, access_denied, and tampered ID token signature', async () => {
    const noCookie = await request(app.getHttpServer())
      .get('/api/auth/google/callback?state=abc&code=good-code')
      .expect(302);
    expect(noCookie.headers.location).toBe(
      `${WEB_URL}/sign-in?error=invalid-state`,
    );

    const other = await start();
    const mine = await start();
    const wrongBrowser = await callback({
      state: other.state,
      cookie: mine.cookie,
    });
    expect(wrongBrowser.headers.location).toBe(
      `${WEB_URL}/sign-in?error=invalid-state`,
    );

    const denied = await callback(await start(), 'error=access_denied');
    expect(denied.headers.location).toBe(
      `${WEB_URL}/sign-in?error=access-denied`,
    );

    oidc.setTamperSignature(true);
    const badSig = await callback(await start());
    expect(badSig.headers.location).toBe(
      `${WEB_URL}/sign-in?error=provider-error`,
    );
  });

  it('supports mobile login with PKCE and rejects Origin or bad verifier on /exchange', async () => {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');

    const flow = await start(`client=mobile&codeChallenge=${challenge}`);
    expect(flow.location.searchParams.get('redirect_uri')).toBe(
      REDIRECT_MOBILE,
    );

    const cb = await callback(flow);

    expect(oidc.lastRedirectUri()).toBe(REDIRECT_MOBILE);
    const cbUrl = new URL(cb.headers.location as string);
    expect(cbUrl.protocol).toBe('area:');
    const loginCode = cbUrl.searchParams.get('code')!;
    expect(loginCode).toBeTruthy();

    // Any Origin on /exchange -> 403 forbidden-origin.
    await request(app.getHttpServer())
      .post('/api/auth/google/exchange')
      .set('Origin', WEB_URL)
      .send({ code: loginCode, codeVerifier: verifier })
      .expect(403);

    // Valid mobile exchange -> 200 with accessToken + refreshToken.
    const exchanged = await request(app.getHttpServer())
      .post('/api/auth/google/exchange')
      .send({ code: loginCode, codeVerifier: verifier })
      .expect(200);
    expect(exchanged.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
    });

    // Single-use code: replay -> 401 invalid-token.
    await request(app.getHttpServer())
      .post('/api/auth/google/exchange')
      .send({ code: loginCode, codeVerifier: verifier })
      .expect(401);
  });

  describe('link from settings', () => {
    function bearer(userId: string): string {
      const now = Math.floor(Date.now() / 1000);
      const jwt = signJwt(
        { sub: userId, iat: now, exp: now + 900 },
        process.env.JWT_SECRET!,
      );
      return `Bearer ${jwt}`;
    }

    async function newUser(email: string): Promise<string> {
      const id = randomUUID();
      await pool.query(
        'INSERT INTO users (id, email, password_hash, email_verified_at) VALUES ($1, $2, $3, now())',
        [id, email, 'argon2-hash'],
      );
      return id;
    }

    async function startLink(userId: string) {
      const res = await request(app.getHttpServer())
        .post('/api/me/identities/google/start')
        .set('Authorization', bearer(userId))
        .expect(200);
      const location = new URL(res.body.url as string);
      expect(location.searchParams.get('redirect_uri')).toBe(REDIRECT_WEB);
      return {
        state: location.searchParams.get('state')!,
        cookie: cookiePair(res, 'login_state')!,
      };
    }

    async function identities() {
      const { rows } = await pool.query<{ user_id: string; subject: string }>(
        'SELECT user_id, subject FROM user_identity ORDER BY subject',
      );
      return rows;
    }

    it('links a Google account with a different email to the signed-in user', async () => {
      const bob = await newUser('bob@example.com');

      const cb = await callback(await startLink(bob));

      expect(cb.headers.location).toBe(`${WEB_URL}/settings?linked=google`);
      expect(cookiePair(cb, 'refresh_token')).toBeUndefined();
      expect(await identities()).toEqual([
        { user_id: bob, subject: 'google-sub-1' },
      ]);

      // The reported bug: the next Google login lands on bob, not on a new user.
      const login = await callback(await start());
      expect(login.headers.location).toBe(`${WEB_URL}/`);
      const { rows } = await pool.query('SELECT id FROM users');
      expect(rows).toEqual([{ id: bob }]);
    });

    it('relinking the same sub is idempotent', async () => {
      const bob = await newUser('bob@example.com');
      await callback(await startLink(bob));

      const cb = await callback(await startLink(bob));

      expect(cb.headers.location).toBe(`${WEB_URL}/settings?linked=google`);
      expect(await identities()).toHaveLength(1);
    });

    it('refuses a sub already linked to another user', async () => {
      const alice = await newUser('alice@example.com');
      const bob = await newUser('bob@example.com');
      await callback(await startLink(alice));

      const cb = await callback(await startLink(bob));

      expect(cb.headers.location).toBe(
        `${WEB_URL}/settings?error=google-already-linked`,
      );
      expect(await identities()).toEqual([
        { user_id: alice, subject: 'google-sub-1' },
      ]);
    });

    it('refuses a second Google account for the same user', async () => {
      const bob = await newUser('bob@example.com');
      await callback(await startLink(bob));

      oidc.setClaims({ sub: 'google-sub-2' });
      const cb = await callback(await startLink(bob));

      expect(cb.headers.location).toBe(
        `${WEB_URL}/settings?error=google-already-linked`,
      );
      expect(await identities()).toEqual([
        { user_id: bob, subject: 'google-sub-1' },
      ]);
    });

    it('does not require a verified Google email', async () => {
      const bob = await newUser('bob@example.com');
      oidc.setClaims({ email_verified: false });

      const cb = await callback(await startLink(bob));

      expect(cb.headers.location).toBe(`${WEB_URL}/settings?linked=google`);
    });

    it('requires a session to start', async () => {
      await request(app.getHttpServer())
        .post('/api/me/identities/google/start')
        .expect(401);
    });

    it('a link state cannot be reused', async () => {
      const bob = await newUser('bob@example.com');
      const flow = await startLink(bob);
      await callback(flow);

      const replay = await callback(flow);

      expect(replay.headers.location).toBe(
        `${WEB_URL}/sign-in?error=invalid-state`,
      );
    });

    it('returns to settings when access is denied', async () => {
      const bob = await newUser('bob@example.com');

      const cb = await callback(await startLink(bob), 'error=access_denied');

      expect(cb.headers.location).toBe(
        `${WEB_URL}/settings?error=access-denied`,
      );
      expect(await identities()).toEqual([]);
    });
  });
});
