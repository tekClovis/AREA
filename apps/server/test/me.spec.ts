import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { request } from './contract';
import { signJwt } from './jwt';
import { startPostgres } from './postgres';

describe('me api', () => {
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
      [id, email, 'not-a-real-hash'],
    );
    return id;
  }

  it('returns the email, its confirmation and no Google link', async () => {
    const id = await newUser('Jo@Example.org');
    const res = await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', bearer(id));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      email: 'Jo@Example.org',
      emailConfirmed: true,
      googleLinked: false,
    });
  });

  it('reports a linked Google identity', async () => {
    const id = await newUser(`${randomUUID()}@example.org`);
    await pool.query(
      "INSERT INTO user_identity (user_id, provider, subject) VALUES ($1, 'google', $2)",
      [id, randomUUID()],
    );
    const res = await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', bearer(id));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ googleLinked: true });
  });

  it('answers 401 without a token', async () => {
    const res = await request(app.getHttpServer()).get('/api/me');
    expect(res.status).toBe(401);
  });

  // A valid token can outlive its user (account deleted): treat it as signed out.
  it('answers 401 when the user no longer exists', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', bearer(randomUUID()));
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ type: '/errors/unauthorized' });
  });
});
