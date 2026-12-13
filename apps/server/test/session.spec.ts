import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { Writable } from 'node:stream';
import { hash } from '@node-rs/argon2';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { pinoHttp } from 'pino-http';
import { request } from './contract';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { httpLoggerOptions } from '../src/config/logger';
import { startPostgres } from './postgres';
import { ThrottlerGuard } from '@nestjs/throttler';

const PASSWORD = 'correct horse battery';
// The web app's own origin, as nginx forwards it (Host kept, docs/architecture/api.md §1).
const HOST = 'localhost:8081';
const OWN_ORIGIN = `http://${HOST}`;

const decode = (jwt: string) => {
  const [head, payload] = jwt
    .split('.')
    .slice(0, 2)
    .map((part) => JSON.parse(Buffer.from(part, 'base64url').toString()));
  return { head, payload };
};
const sha256 = (token: string) => createHash('sha256').update(token).digest();

describe('session api', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let app: NestExpressApplication;

  let databaseUrl: string;

  // ConfigModule validates when evaluated: stub first, then import fresh.
  async function start(
    env: Record<string, string> = {},
  ): Promise<NestExpressApplication> {
    vi.stubEnv('DATABASE_URL', databaseUrl);
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    vi.resetModules();
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    const started = moduleRef.createNestApplication<NestExpressApplication>({
      bufferLogs: true,
    });
    configureApp(started);
    await started.init();
    return started;
  }

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    databaseUrl = postgres.url;
    pool = new Pool({ connectionString: postgres.url });
    app = await start();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  // Inserted directly: register/confirm are #41's, tested there.
  async function createUser(
    email: string,
    options: { confirmed?: boolean; passwordless?: boolean } = {},
  ): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, email_verified_at)
       VALUES ($1, $2, CASE WHEN $3 THEN now() END) RETURNING id`,
      [
        email,
        options.passwordless ? null : await hash(PASSWORD),
        options.confirmed ?? true,
      ],
    );
    return rows[0]!.id;
  }

  const refreshRows = async (userId: string) =>
    (
      await pool.query<{ token_hash: Buffer; expires_at: Date }>(
        'SELECT token_hash, expires_at FROM refresh_token WHERE user_id = $1',
        [userId],
      )
    ).rows;

  const login = (
    email: string,
    password: string,
    headers: Record<string, string> = {},
  ) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .set(headers)
      .send({ email, password });

  describe('login', () => {
    it('returns both tokens in the body to the mobile app', async () => {
      const id = await createUser('mobile@example.org');

      const res = await login('mobile@example.org', PASSWORD);

      expect(res.status).toBe(200);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.body).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
      });
      const { head, payload } = decode(res.body.accessToken);
      expect(head.alg).toBe('HS256');
      expect(payload.sub).toBe(id);
      expect(payload.exp - payload.iat).toBe(900);
      const rows = await refreshRows(id);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.token_hash).toEqual(sha256(res.body.refreshToken));
      const thirtyDays = Date.now() + 30 * 24 * 3600 * 1000;
      expect(Math.abs(rows[0]!.expires_at.getTime() - thirtyDays)).toBeLessThan(
        5000,
      );
    });

    it('puts the refresh token in an httpOnly cookie for the web app', async () => {
      await createUser('web@example.org');

      const res = await login('web@example.org', PASSWORD, {
        Host: HOST,
        Origin: OWN_ORIGIN,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ accessToken: expect.any(String) });
      const cookie = res.headers['set-cookie']?.[0] ?? '';
      expect(cookie).toMatch(/^refresh_token=[A-Za-z0-9_-]{43};/);
      expect(cookie).toContain('Max-Age=2592000');
      expect(cookie).toContain('Path=/api/auth');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Strict');
      expect(cookie).not.toContain('Secure');
    });

    it('matches the email in any case', async () => {
      await createUser('ada@example.org');

      const res = await login('ADA@EXAMPLE.ORG', PASSWORD);

      expect(res.status).toBe(200);
    });

    it.each([
      ['a wrong password', 'wrong@example.org', 'not the password', {}],
      ['an unknown email', 'nobody@example.org', PASSWORD, null],
      [
        'an account without a password',
        'google@example.org',
        PASSWORD,
        { passwordless: true },
      ],
      [
        'an unconfirmed account with a wrong password',
        'pending-wrong@example.org',
        'not the password',
        { confirmed: false },
      ],
    ])(
      'refuses %s with 401 invalid-credentials',
      async (_, email, password, user) => {
        if (user) await createUser(email, user);

        const res = await login(email, password);

        expect(res.status).toBe(401);
        expect(res.body.type).toBe('/errors/invalid-credentials');
      },
    );

    it('refuses an unconfirmed account only once the password matched', async () => {
      const id = await createUser('pending@example.org', { confirmed: false });

      const res = await login('pending@example.org', PASSWORD);

      expect(res.status).toBe(403);
      expect(res.body.type).toBe('/errors/email-not-confirmed');
      expect(await refreshRows(id)).toHaveLength(0);
    });

    it('refuses a foreign Origin before checking anything', async () => {
      const id = await createUser('evil-target@example.org');

      const res = await login('evil-target@example.org', PASSWORD, {
        Origin: 'http://evil.example',
      });

      expect(res.status).toBe(403);
      expect(res.body.type).toBe('/errors/forbidden-origin');
      expect(await refreshRows(id)).toHaveLength(0);
    });

    it('ignores X-Forwarded-Proto from an untrusted caller', async () => {
      const id = await createUser('proto@example.org');

      const res = await login('proto@example.org', PASSWORD, {
        Host: HOST,
        Origin: `https://${HOST}`,
        'X-Forwarded-Proto': 'https',
      });

      expect(res.status).toBe(403);
      expect(res.body.type).toBe('/errors/forbidden-origin');
      expect(await refreshRows(id)).toHaveLength(0);
    });

    it('never marks the cookie Secure on a forged X-Forwarded-Proto', async () => {
      await createUser('forged-secure@example.org');

      const res = await login('forged-secure@example.org', PASSWORD, {
        Host: HOST,
        Origin: OWN_ORIGIN,
        'X-Forwarded-Proto': 'https',
      });

      expect(res.status).toBe(200);
      expect(res.headers['set-cookie']?.[0]).not.toContain('Secure');
    });

    it('takes as long for an unknown email as for a wrong password', async () => {
      await createUser('timing@example.org');
      const median = async (email: string) => {
        const times: number[] = [];
        for (let i = 0; i < 5; i++) {
          const start = performance.now();
          await login(email, 'not the password');
          times.push(performance.now() - start);
        }
        return times.sort((a, b) => a - b)[2]!;
      };

      const wrongPassword = await median('timing@example.org');
      const unknownEmail = await median('nobody-timing@example.org');

      expect(unknownEmail).toBeGreaterThanOrEqual(wrongPassword * 0.5);
    });
  });

  const post = (
    path: 'refresh' | 'logout',
    headers: Record<string, string> = {},
    body?: object,
  ) => {
    const req = request(app.getHttpServer())
      .post(`/api/auth/${path}`)
      .set(headers);
    return body ? req.send(body) : req;
  };
  const web = { Host: HOST, Origin: OWN_ORIGIN };
  const cookieOf = (res: Awaited<ReturnType<typeof post>>) =>
    (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0] ?? '';
  const tokenIn = (cookie: string) =>
    /^refresh_token=([^;]*)/.exec(cookie)?.[1] ?? '';

  // A fresh user and a mobile session: both token sources are built from it.
  async function session(email: string) {
    const id = await createUser(email);
    const res = await login(email, PASSWORD);
    return { id, refreshToken: res.body.refreshToken as string };
  }

  describe('refresh', () => {
    // docs/architecture/api.md §3, required test.
    it('own Origin + cookie: 200, Set-Cookie, no refreshToken in body', async () => {
      const { refreshToken } = await session('r1@example.org');

      const res = await post('refresh', {
        ...web,
        Cookie: `refresh_token=${refreshToken}`,
      });

      // What a browser sends: no body at all (Review Focus 1).
      expect(res.request.getHeader('content-type')).toBeUndefined();
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ accessToken: expect.any(String) });
      expect(tokenIn(cookieOf(res))).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('own Origin + body token: 401', async () => {
      const { refreshToken } = await session('r2@example.org');

      const res = await post('refresh', web, { refreshToken });

      expect(res.status).toBe(401);
      expect(res.body.type).toBe('/errors/invalid-token');
    });

    it('no Origin + cookie: 401', async () => {
      const { refreshToken } = await session('r3@example.org');

      const res = await post('refresh', {
        Cookie: `refresh_token=${refreshToken}`,
      });

      expect(res.status).toBe(401);
      expect(res.body.type).toBe('/errors/invalid-token');
    });

    it('foreign Origin + cookie: 403', async () => {
      const { refreshToken } = await session('r4@example.org');

      const res = await post('refresh', {
        Origin: 'http://evil.example',
        Cookie: `refresh_token=${refreshToken}`,
      });

      expect(res.status).toBe(403);
      expect(res.body.type).toBe('/errors/forbidden-origin');
    });

    it('no Origin + body token: 200, refreshToken in body, no Set-Cookie', async () => {
      const { refreshToken } = await session('r5@example.org');

      const res = await post('refresh', {}, { refreshToken });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
      });
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('no Origin + X-Area-Client: web + body token: 403', async () => {
      const { refreshToken } = await session('r6@example.org');

      const res = await post(
        'refresh',
        { 'X-Area-Client': 'web' },
        { refreshToken },
      );

      expect(res.status).toBe(403);
      expect(res.body.type).toBe('/errors/forbidden-origin');
    });

    it('rotates: the old token stops working, the new one works once', async () => {
      const { id, refreshToken } = await session('rotate@example.org');

      const first = await post('refresh', {}, { refreshToken });
      const replay = await post('refresh', {}, { refreshToken });
      const second = await post(
        'refresh',
        {},
        { refreshToken: first.body.refreshToken },
      );

      expect(first.status).toBe(200);
      expect(first.body.refreshToken).not.toBe(refreshToken);
      expect(decode(first.body.accessToken).payload.sub).toBe(id);
      expect(replay.status).toBe(401);
      expect(replay.body.type).toBe('/errors/invalid-token');
      expect(second.status).toBe(200);
      const rows = await refreshRows(id);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.token_hash).toEqual(sha256(second.body.refreshToken));
      const thirtyDays = Date.now() + 30 * 24 * 3600 * 1000;
      expect(Math.abs(rows[0]!.expires_at.getTime() - thirtyDays)).toBeLessThan(
        5000,
      );
    });

    it('refuses an expired token', async () => {
      const { id, refreshToken } = await session('expired@example.org');
      await pool.query(
        "UPDATE refresh_token SET expires_at = now() - interval '1 second' WHERE user_id = $1",
        [id],
      );

      const res = await post('refresh', {}, { refreshToken });

      expect(res.status).toBe(401);
      expect(res.body.type).toBe('/errors/invalid-token');
    });

    it('lets exactly one of two concurrent refreshes win', async () => {
      const { id, refreshToken } = await session('tabs@example.org');
      // Hold the row so both refreshes are inside Postgres at once, not one after the other.
      const blocker = await pool.connect();
      let pending: Promise<Awaited<ReturnType<typeof post>>[]>;
      try {
        await blocker.query('BEGIN');
        await blocker.query(
          'SELECT 1 FROM refresh_token WHERE user_id = $1 FOR UPDATE',
          [id],
        );

        // Promise.all calls then(), which is what makes supertest send.
        pending = Promise.all([
          post('refresh', {}, { refreshToken }),
          post('refresh', {}, { refreshToken }),
        ]);
        await vi.waitFor(
          async () => {
            const { rows } = await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM pg_stat_activity
               WHERE datname = current_database() AND wait_event_type = 'Lock'`,
            );
            expect(rows[0]!.n).toBe(2);
          },
          { timeout: 5000 },
        );
      } finally {
        await blocker.query('COMMIT');
        blocker.release();
      }
      const results = await pending;

      expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
      expect(await refreshRows(id)).toHaveLength(1);
    });

    it('refuses an oversized token as invalid input', async () => {
      const res = await post(
        'refresh',
        {},
        { refreshToken: 'x'.repeat(10_000) },
      );

      expect(res.status).toBe(400);
      expect(res.body.type).toBe('/errors/validation');
    });
  });

  describe('logout', () => {
    it('revokes the mobile token and stays 204 when repeated', async () => {
      const { refreshToken } = await session('out@example.org');

      const first = await post('logout', {}, { refreshToken });
      const again = await post('logout', {}, { refreshToken });
      const refresh = await post('refresh', {}, { refreshToken });

      expect(first.status).toBe(204);
      expect(again.status).toBe(204);
      expect(refresh.status).toBe(401);
    });

    it('answers 204 with an unknown token or none', async () => {
      expect(
        (await post('logout', {}, { refreshToken: 'unknown' })).status,
      ).toBe(204);
      expect((await post('logout')).status).toBe(204);
    });

    it('clears the web cookie from a request without a body', async () => {
      const { id, refreshToken } = await session('web-out@example.org');

      const res = await post('logout', {
        ...web,
        Cookie: `refresh_token=${refreshToken}`,
      });

      expect(res.status).toBe(204);
      const cookie = cookieOf(res);
      expect(cookie).toMatch(/^refresh_token=;/);
      expect(cookie).toContain('Max-Age=0');
      expect(cookie).toContain('Path=/api/auth');
      expect(await refreshRows(id)).toHaveLength(0);
    });

    it('refuses a foreign Origin', async () => {
      const res = await post('logout', { Origin: 'http://evil.example' });

      expect(res.status).toBe(403);
      expect(res.body.type).toBe('/errors/forbidden-origin');
    });
  });

  describe('behind the trusted proxy', () => {
    let proxied: NestExpressApplication;

    beforeAll(async () => {
      // supertest connects from loopback: make it the trusted proxy.
      proxied = await start({ TRUSTED_PROXY: '127.0.0.1' });
    }, 60_000);

    afterAll(async () => {
      await proxied?.close();
    });

    it('marks the cookie Secure when the proxy says https', async () => {
      await createUser('https@example.org');

      const res = await request(proxied.getHttpServer())
        .post('/api/auth/login')
        .set({
          Host: HOST,
          Origin: `https://${HOST}`,
          'X-Forwarded-Proto': 'https',
        })
        .send({ email: 'https@example.org', password: PASSWORD });

      expect(res.status).toBe(200);
      expect(cookieOf(res)).toContain('Secure');
    });
  });

  describe('logs', () => {
    it('never contain the password or a token', async () => {
      const lines: string[] = [];
      const stream = new Writable({
        write(chunk: Buffer, _encoding, done) {
          lines.push(chunk.toString());
          done();
        },
      });
      // The production HTTP log options, in front of the real app.
      const log = pinoHttp(httpLoggerOptions('info'), stream);
      const handler = app.getHttpAdapter().getInstance();
      const server = createServer((req, res) => {
        log(req, res);
        handler(req, res);
      });
      await createUser('logs@example.org');

      const mobile = await request(server)
        .post('/api/auth/login')
        .send({ email: 'logs@example.org', password: PASSWORD });
      const browser = await request(server)
        .post('/api/auth/login')
        .set(web)
        .send({ email: 'logs@example.org', password: PASSWORD });
      const cookieToken = tokenIn(cookieOf(browser));
      const refreshed = await request(server)
        .post('/api/auth/refresh')
        .set({ ...web, Cookie: `refresh_token=${cookieToken}` });
      await request(server)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${mobile.body.accessToken}`)
        .send({ refreshToken: mobile.body.refreshToken });
      await vi.waitFor(() => expect(lines).toHaveLength(4));

      const output = lines.join('');
      for (const secret of [
        PASSWORD,
        mobile.body.accessToken,
        mobile.body.refreshToken,
        cookieToken,
        tokenIn(cookieOf(refreshed)),
        refreshed.body.accessToken,
      ]) {
        expect(secret).toBeTruthy();
        expect(output).not.toContain(secret);
      }
    });
  });
});
