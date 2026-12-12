import { randomBytes, randomUUID } from 'node:crypto';
import { Logger, type INestApplicationContext } from '@nestjs/common';
import { verify } from '@node-rs/argon2';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { request } from './contract';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hashToken } from '../src/auth/confirmation-token';
import { startMailpit } from './mailpit';
import { startPostgres } from './postgres';
import { until } from './until';
import { ThrottlerGuard } from '@nestjs/throttler';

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
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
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

  const resend = (email: string) =>
    request(app.getHttpServer())
      .post('/api/auth/confirm/resend')
      .send({ email });

  const confirm = (token: string, password = 'correct horse battery') =>
    request(app.getHttpServer())
      .post('/api/auth/confirm')
      .send({ token, password });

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

  it('refuses a confirmed email in any case', async () => {
    await pool.query(
      "UPDATE users SET email_verified_at = now() WHERE lower(email) = 'ada@example.org'",
    );

    const res = await register('ADA@EXAMPLE.ORG', 'correct horse battery');

    expect(res.status).toBe(409);
    expect(res.body.type).toBe('/errors/email-taken');
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM users WHERE lower(email) = 'ada@example.org'",
    );
    expect(rows[0].n).toBe(1);
  });

  it('replaces an unconfirmed account on re-register', async () => {
    const first = await register('Squat@Example.org', 'first password aaaa');
    const before = await pool.query<{ updated_at: Date }>(
      'SELECT updated_at FROM users WHERE id = $1',
      [first.body.id],
    );
    const second = await register('SQUAT@example.org', 'second password bbb');

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toEqual({
      id: first.body.id,
      email: 'SQUAT@example.org',
    });
    const { rows } = await pool.query(
      "SELECT email, password_hash, updated_at FROM users WHERE lower(email) = 'squat@example.org'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].updated_at.getTime()).toBeGreaterThan(
      before.rows[0]!.updated_at.getTime(),
    );
    expect(rows[0].email).toBe('SQUAT@example.org');
    expect(await verify(rows[0].password_hash, 'second password bbb')).toBe(
      true,
    );
    expect(await verify(rows[0].password_hash, 'first password aaaa')).toBe(
      false,
    );
  });

  it('re-registering keeps the earlier link, which then needs the new password', async () => {
    const first = await register('links@example.org', 'first password aaaa');
    await pool.query(
      "INSERT INTO email_confirmation (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
      [hashToken('known'), first.body.id],
    );

    const second = await register('links@example.org', 'second password bbb');

    expect(second.status).toBe(201);
    const { rows } = await pool.query(
      'SELECT 1 FROM email_confirmation WHERE user_id = $1',
      [first.body.id],
    );
    expect(rows).toHaveLength(1);
    const old = await confirm('known', 'first password aaaa');
    expect(old.status).toBe(401);
    expect(old.body.type).toBe('/errors/invalid-credentials');
    expect((await confirm('known', 'second password bbb')).status).toBe(204);
  });

  it('never deadlocks a confirm against a re-registration', async () => {
    for (let i = 0; i < 5; i++) {
      const email = `lock${i}@example.org`;
      const known = `known-${i}`;
      const user = await register(email, 'first password aaaa');
      await pool.query(
        "INSERT INTO email_confirmation (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
        [hashToken(known), user.body.id],
      );

      const [confirmed, again] = await Promise.all([
        confirm(known, 'first password aaaa'),
        register(email, 'second password bbb'),
      ]);

      expect([204, 401]).toContain(confirmed.status);
      // 409 when the confirm won the race: the account is then confirmed.
      expect([201, 409]).toContain(again.status);
    }
  }, 30_000);

  it('refuses re-register of a confirmed account', async () => {
    const first = await register('done@example.org', 'correct horse battery');
    await pool.query(
      'UPDATE users SET email_verified_at = now() WHERE id = $1',
      [first.body.id],
    );

    const res = await register('Done@example.org', 'another password 1');

    expect(res.status).toBe(409);
    expect(res.body.type).toBe('/errors/email-taken');
    const { rows } = await pool.query(
      'SELECT password_hash FROM users WHERE id = $1',
      [first.body.id],
    );
    expect(await verify(rows[0].password_hash, 'correct horse battery')).toBe(
      true,
    );
  });

  it.each([11, 129])('refuses a password of %i characters', async (length) => {
    const res = await register('short@example.org', 'x'.repeat(length));

    expect(res.status).toBe(400);
    expect(res.body.errors[0].pointer).toBe('#/password');
  });

  it('answers 201 twice to two simultaneous registers of a new email', async () => {
    const responses = await Promise.all([
      register('race@example.org', 'correct horse battery'),
      register('race@example.org', 'correct horse battery'),
    ]);

    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    const { rows } = await pool.query<{ id: string }>(
      "SELECT id FROM users WHERE lower(email) = 'race@example.org'",
    );
    expect(rows).toHaveLength(1);
    const queued = (await jobs()).filter(
      (j) => (j.data as { userId: string }).userId === rows[0]!.id,
    );
    expect(queued).toHaveLength(1);
  });

  it('answers 204 and queues one job for unknown, confirmed and unconfirmed emails', async () => {
    const pending = await register('p@example.org', 'correct horse battery');
    await pool.query(
      "INSERT INTO users (email, password_hash, email_verified_at) VALUES ('c@example.org', 'x', now())",
    );
    const before = (await jobs()).length;

    for (const email of ['p@example.org', 'c@example.org', 'u@example.org']) {
      const res = await resend(email);
      expect(res.status).toBe(204);
    }

    const added = (await jobs()).slice(before);
    // The pending address still has its register job: singleton, so no second one.
    expect(added).toHaveLength(2);
    const forPending = (await jobs()).filter(
      (j) => (j.data as { userId: string }).userId === pending.body.id,
    );
    expect(forPending).toHaveLength(1);
    expect(forPending[0]!.singleton_key).toBe(pending.body.id);
    for (const j of added) {
      expect(j.data).toMatchObject({ userId: null });
      expect(j.singleton_key).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it('queues nothing while a mail is still pending', async () => {
    const res = await register('wait@example.org', 'correct horse battery');

    expect((await resend('wait@example.org')).status).toBe(204);

    const queued = (await jobs()).filter(
      (j) => (j.data as { userId: string }).userId === res.body.id,
    );
    expect(queued).toHaveLength(1);
  });

  it.each([
    {},
    { password: 'correct horse battery' },
    { token: 'a', password: '' },
    { token: 'a' },
    { token: '', password: 'correct horse battery' },
    { token: 'a'.repeat(10_000), password: 'correct horse battery' },
  ])('refuses a malformed confirm body %#', async (body) => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/confirm')
      .send(body);

    expect(res.status).toBe(400);
    expect(res.body.type).toBe('/errors/validation');
  });

  it('refuses an unknown token', async () => {
    const res = await confirm(randomBytes(32).toString('base64url'));

    expect(res.status).toBe(401);
    expect(res.body.type).toBe('/errors/invalid-token');
  });
});

describe('confirmation mail', () => {
  let stopPostgres: () => Promise<void>;
  let mailpit: Awaited<ReturnType<typeof startMailpit>>;
  let pool: Pool;
  let app: NestExpressApplication;
  let worker: INestApplicationContext;
  let transport: { sendMail: (options: { to: string }) => Promise<unknown> };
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
    const { MAIL_TRANSPORT } = await import('../src/mail/mail.constants.js');
    const { hashToken } = await import('../src/auth/confirmation-token.js');
    const { confirmationMail } =
      await import('../src/auth/confirmation-mail.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bufferLogs: true,
    });
    configureApp(app);
    await app.init();
    worker = await NestFactory.createApplicationContext(WorkerModule, {
      logger: false,
    });
    const service = worker.get(ConfirmationMailService);
    transport = worker.get(MAIL_TRANSPORT);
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

  const resend = (email: string) =>
    request(app.getHttpServer())
      .post('/api/auth/confirm/resend')
      .send({ email });

  const confirm = (token: string, password = 'correct horse battery') =>
    request(app.getHttpServer())
      .post('/api/auth/confirm')
      .send({ token, password });

  const tokenOf = (text: string) =>
    /#token=([A-Za-z0-9_-]{43})/.exec(text)![1]!;

  // Register already took the user's mail slot: drop its job to act as if a minute had passed.
  const freeSlot = (email: string) =>
    pool.query(
      `DELETE FROM pgboss.job WHERE name = 'mail.send_confirmation'
       AND singleton_key = (SELECT id::text FROM users WHERE lower(email) = lower($1))`,
      [email],
    );

  it('confirms once with the mailed token', async () => {
    const res = await register('once@example.org');
    const token = tokenOf((await mailTo('once@example.org'))[0]!.text);

    expect((await confirm(token)).status).toBe(204);

    const { rows } = await pool.query(
      'SELECT email_verified_at FROM users WHERE id = $1',
      [res.body.id],
    );
    expect(rows[0].email_verified_at).not.toBeNull();
    const again = await confirm(token);
    expect(again.status).toBe(401);
    expect(again.body.type).toBe('/errors/invalid-token');
  }, 20_000);

  it('refuses an expired token', async () => {
    const res = await register('expired@example.org');
    const token = tokenOf((await mailTo('expired@example.org'))[0]!.text);
    await pool.query(
      "UPDATE email_confirmation SET expires_at = now() - interval '1 second' WHERE user_id = $1",
      [res.body.id],
    );

    expect((await confirm(token)).status).toBe(401);

    const { rows } = await pool.query(
      'SELECT email_verified_at FROM users WHERE id = $1',
      [res.body.id],
    );
    expect(rows[0].email_verified_at).toBeNull();
  }, 20_000);

  it('a resend replaces the first token', async () => {
    await register('again@example.org');
    const first = tokenOf((await mailTo('again@example.org'))[0]!.text);
    await freeSlot('again@example.org');

    expect((await resend('again@example.org')).status).toBe(204);
    const messages = await until(async () => {
      const found = await mailpit.messages('again@example.org');
      return found.length > 1 ? found : undefined;
    });
    const tokens = messages.map((m) => tokenOf(m.text));
    const second = tokens.find((t) => t !== first)!;

    expect((await confirm(first)).status).toBe(401);
    expect((await confirm(second)).status).toBe(204);
  }, 30_000);

  const reregister = (email: string, password: string) =>
    request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password });

  it('an earlier link confirms only the current password', async () => {
    await register('rereg@example.org');
    const first = tokenOf((await mailTo('rereg@example.org'))[0]!.text);

    expect(
      (await reregister('rereg@example.org', 'another password 2')).status,
    ).toBe(201);

    const old = await confirm(first, 'correct horse battery');
    expect(old.status).toBe(401);
    expect(old.body.type).toBe('/errors/invalid-credentials');
    expect((await confirm(first, 'another password 2')).status).toBe(204);
  }, 30_000);

  it('refuses a wrong password and keeps the link usable', async () => {
    await register('wrongpw@example.org');
    const token = tokenOf((await mailTo('wrongpw@example.org'))[0]!.text);

    const wrong = await confirm(token, 'not the password');
    expect(wrong.status).toBe(401);
    expect(wrong.body.type).toBe('/errors/invalid-credentials');

    expect((await confirm(token)).status).toBe(204);
  }, 20_000);

  it('refuses the previous password after a re-registration', async () => {
    await register('prevpw@example.org');
    const first = tokenOf((await mailTo('prevpw@example.org'))[0]!.text);
    await reregister('prevpw@example.org', 'another password 2');

    const old = await confirm(first);
    expect(old.status).toBe(401);
    expect(old.body.type).toBe('/errors/invalid-credentials');
    expect((await confirm(first, 'another password 2')).status).toBe(204);
  }, 30_000);

  it('finds the account whatever the case', async () => {
    await register('case@example.org');
    await mailTo('case@example.org');
    await freeSlot('case@example.org');

    expect((await resend('CASE@EXAMPLE.ORG')).status).toBe(204);

    const messages = await until(async () => {
      const found = await mailpit.messages('case@example.org');
      return found.length > 1 ? found : undefined;
    });
    expect(messages).toHaveLength(2);
  }, 30_000);

  const mailsTo = (address: string, count: number) =>
    until(async () => {
      const found = await mailpit.messages(address);
      return found.length >= count ? found : undefined;
    });

  // singletonSeconds uses fixed slots: stay clear of a boundary falling between the two resends.
  const insideSlot = async () => {
    const into = Date.now() % 60_000;
    if (into > 45_000)
      await new Promise((r) => setTimeout(r, 60_000 - into + 2_000));
  };

  it('sends at most one resend mail per minute per account', async () => {
    await insideSlot();
    await register('cooldown@example.org');
    const [registered] = await mailsTo('cooldown@example.org', 1);
    const first = tokenOf(registered!.text);
    await freeSlot('cooldown@example.org');

    expect((await resend('cooldown@example.org')).status).toBe(204);
    const two = await mailsTo('cooldown@example.org', 2);
    const second = two.map((m) => tokenOf(m.text)).find((t) => t !== first)!;

    expect((await resend('cooldown@example.org')).status).toBe(204);
    await new Promise((r) => setTimeout(r, 3_000));

    expect(await mailpit.messages('cooldown@example.org')).toHaveLength(2);
    expect((await confirm(second)).status).toBe(204);
  }, 45_000);

  it('throttles re-registration mails like resends', async () => {
    await insideSlot();
    await register('rethrottle@example.org');
    const [registered] = await mailsTo('rethrottle@example.org', 1);
    const first = tokenOf(registered!.text);

    expect(
      (await reregister('rethrottle@example.org', 'another password 2')).status,
    ).toBe(201);
    await new Promise((r) => setTimeout(r, 3_000));

    expect(await mailpit.messages('rethrottle@example.org')).toHaveLength(1);
    expect((await confirm(first, 'another password 2')).status).toBe(204);
  }, 45_000);

  it('mails nothing for an unknown email', async () => {
    expect((await resend('nobody@example.org')).status).toBe(204);

    await new Promise((r) => setTimeout(r, 3_000));
    expect(await mailpit.messages('nobody@example.org')).toHaveLength(0);
  }, 20_000);

  // Spies on the worker's own transport, so the real `work` handler and pg-boss retry run.
  it('never stores or logs the recipient when sending fails', async () => {
    const address = 'fails@example.org';
    const smtpError = Object.assign(
      new Error(`Can't send mail to ${address}`),
      {
        code: 'EENVELOPE',
        responseCode: 550,
        rejected: [address],
        response: `550 ${address} unknown`,
        command: 'RCPT TO',
      },
    );
    const sendMail = transport.sendMail.bind(transport);
    vi.spyOn(transport, 'sendMail').mockImplementation((options) =>
      options.to === address ? Promise.reject(smtpError) : sendMail(options),
    );
    const warn = vi.spyOn(Logger.prototype, 'warn');

    try {
      const res = await register(address);
      const output = await until(async () => {
        const { rows } = await pool.query<{ output: unknown }>(
          `SELECT output FROM pgboss.job
           WHERE name = 'mail.send_confirmation' AND data->>'userId' = $1
             AND state IN ('retry', 'failed')`,
          [res.body.id],
        );
        return rows[0]?.output;
      });

      const stored = JSON.stringify(output);
      expect(stored).toContain('EENVELOPE');
      expect(stored).not.toContain(address);
      expect(warn).toHaveBeenCalled();
      for (const call of warn.mock.calls) {
        const logged = JSON.stringify(call);
        expect(logged).not.toContain(address);
        expect(logged).not.toContain('550 ');
      }
    } finally {
      vi.restoreAllMocks();
    }
  }, 30_000);

  it('names a send failure without a code by its error name', async () => {
    const address = 'nocode@example.org';
    const sendMail = transport.sendMail.bind(transport);
    vi.spyOn(transport, 'sendMail').mockImplementation((options) =>
      options.to === address
        ? Promise.reject(new Error(`Cannot reach the server for ${address}`))
        : sendMail(options),
    );

    try {
      const res = await register(address);
      const output = await until(async () => {
        const { rows } = await pool.query<{ output: unknown }>(
          `SELECT output FROM pgboss.job
           WHERE name = 'mail.send_confirmation' AND data->>'userId' = $1
             AND state IN ('retry', 'failed')`,
          [res.body.id],
        );
        return rows[0]?.output;
      });

      const stored = JSON.stringify(output);
      expect(stored).toContain('Confirmation mail failed: Error');
      expect(stored).not.toContain(address);
    } finally {
      vi.restoreAllMocks();
    }
  }, 30_000);
});
