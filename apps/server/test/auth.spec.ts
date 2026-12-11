import { randomUUID } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startMailpit } from './mailpit';
import { startPostgres } from './postgres';
import { until } from './until';

describe('auth api', () => {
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

  async function jobs(): Promise<
    { data: unknown; singleton_key: string | null; state: string }[]
  > {
    const { rows } = await pool.query(
      "SELECT data, singleton_key, state FROM pgboss.job WHERE name = 'mail.send_confirmation' ORDER BY created_on",
    );
    return rows;
  }

  const register = (email: string, password: string, language?: string) => {
    const req = request(app.getHttpServer()).post('/api/auth/register');
    if (language) req.set('Accept-Language', language);
    return req.send({ email, password });
  };

  it('registers a user and queues one confirmation job', async () => {
    const res = await register('Ada@Example.org', 'correct horse battery');

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      email: 'Ada@Example.org',
    });
    const { rows } = await pool.query(
      'SELECT password_hash, email_verified_at FROM users WHERE id = $1',
      [res.body.id],
    );
    expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(rows[0].email_verified_at).toBeNull();
    const queued = await jobs();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      data: { userId: res.body.id, locale: 'en' },
      singleton_key: res.body.id,
    });
  });

  it('queues French for a French browser', async () => {
    const res = await register(
      'fr@example.org',
      'correct horse battery',
      'fr-FR,fr;q=0.9',
    );

    expect(res.status).toBe(201);
    const queued = (await jobs()).filter(
      (j) => (j.data as { userId: string }).userId === res.body.id,
    );
    expect(queued).toHaveLength(1);
    expect(queued[0]?.data).toEqual({ userId: res.body.id, locale: 'fr' });
  });

  it('refuses a taken email in any case', async () => {
    const res = await register('ADA@EXAMPLE.ORG', 'correct horse battery');

    expect(res.status).toBe(409);
    expect(res.body.type).toBe('/errors/email-taken');
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM users WHERE lower(email) = 'ada@example.org'",
    );
    expect(rows[0].n).toBe(1);
  });

  it.each([11, 129])('refuses a password of %i characters', async (length) => {
    const res = await register('short@example.org', 'x'.repeat(length));

    expect(res.status).toBe(400);
    expect(res.body.errors[0].pointer).toBe('#/password');
  });

  it('answers one 201 and one 409 to two simultaneous registers', async () => {
    const statuses = (
      await Promise.all([
        register('race@example.org', 'correct horse battery'),
        register('race@example.org', 'correct horse battery'),
      ])
    )
      .map((r) => r.status)
      .sort();

    expect(statuses).toEqual([201, 409]);
  });
});

describe('confirmation mail', () => {
  let stopPostgres: () => Promise<void>;
  let mailpit: Awaited<ReturnType<typeof startMailpit>>;
  let pool: Pool;
  let app: NestExpressApplication;
  let worker: INestApplicationContext;
  let modules: {
    hashToken: (token: string) => Buffer;
    confirmationMail: (
      locale: 'en' | 'fr',
      link: string,
    ) => { subject: string; text: string };
    send: (job: {
      userId: string | null;
      locale: 'en' | 'fr';
    }) => Promise<void>;
  };

  beforeAll(async () => {
    const [postgres, mail] = await Promise.all([
      startPostgres(),
      startMailpit(),
    ]);
    stopPostgres = postgres.stop;
    mailpit = mail;
    pool = new Pool({ connectionString: postgres.url });
    // ConfigModule validates when evaluated: stub first, then import fresh.
    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', mail.smtpUrl);
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    vi.resetModules();
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.js');
    const { WorkerModule } = await import('../src/worker.module.js');
    const { ConfirmationMailService } =
      await import('../src/auth/confirmation-mail.service.js');
    const { hashToken } = await import('../src/auth/confirmation-token.js');
    const { confirmationMail } =
      await import('../src/auth/confirmation-mail.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bufferLogs: true,
    });
    configureApp(app);
    await app.init();
    worker = await NestFactory.createApplicationContext(WorkerModule, {
      logger: false,
    });
    const service = worker.get(ConfirmationMailService);
    modules = {
      hashToken,
      confirmationMail,
      send: (job) => service.send(job),
    };
  }, 180_000);

  afterAll(async () => {
    await worker?.close();
    await app?.close();
    await pool?.end();
    await mailpit?.stop();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  const register = (email: string, language?: string) => {
    const req = request(app.getHttpServer()).post('/api/auth/register');
    if (language) req.set('Accept-Language', language);
    return req.send({ email, password: 'correct horse battery' });
  };

  const mailTo = (address: string) =>
    until(async () => {
      const found = await mailpit.messages(address);
      return found.length > 0 ? found : undefined;
    });

  it('mails a confirmation link after register', async () => {
    const res = await register('mail@example.org');
    expect(res.status).toBe(201);

    const messages = await mailTo('mail@example.org');
    expect(messages).toHaveLength(1);
    const text = messages[0]!.text;
    expect(text).toContain('http://localhost:8081/confirm#token=');
    const token = /#token=([A-Za-z0-9_-]{43})/.exec(text)?.[1];
    expect(token).toBeDefined();
    const { rows } = await pool.query<{
      token_hash: Buffer;
      near: boolean;
    }>(
      `SELECT token_hash,
              abs(extract(epoch from expires_at - (now() + interval '24 hours'))) < 60 AS near
       FROM email_confirmation WHERE user_id = $1`,
      [res.body.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash.equals(modules.hashToken(token!))).toBe(true);
    expect(rows[0]!.near).toBe(true);
  }, 20_000);

  it('writes the mail in French', async () => {
    await register('fr-mail@example.org', 'fr');

    const messages = await mailTo('fr-mail@example.org');
    expect(messages[0]!.subject).toBe(
      modules.confirmationMail('fr', '').subject,
    );
  }, 20_000);

  it('does nothing for no user, a deleted user or a confirmed user', async () => {
    const confirmed = await pool.query<{ id: string }>(
      "INSERT INTO users (email, password_hash, email_verified_at) VALUES ('done@example.org', 'x', now()) RETURNING id",
    );
    const confirmedId = confirmed.rows[0]!.id;
    const deletedId = randomUUID();

    await modules.send({ userId: null, locale: 'en' });
    await modules.send({ userId: deletedId, locale: 'en' });
    await modules.send({ userId: confirmedId, locale: 'en' });

    expect(await mailpit.messages('done@example.org')).toHaveLength(0);
    const { rows } = await pool.query(
      'SELECT 1 FROM email_confirmation WHERE user_id = ANY($1::uuid[])',
      [[deletedId, confirmedId]],
    );
    expect(rows).toHaveLength(0);
  });
});
