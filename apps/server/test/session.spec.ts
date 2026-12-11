import { createHash } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startPostgres } from './postgres';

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

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    // ConfigModule validates when evaluated: stub first, then import fresh.
    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    vi.resetModules();
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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
});
