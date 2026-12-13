import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { TELEGRAM_POLL_QUEUE } from '../src/integrations/telegram/telegram-poller.service';
import { request } from './contract';
import { fakeBoss } from './fake-boss';
import { signJwt } from './jwt';
import { startPostgres } from './postgres';
import { until } from './until';

const BOT_TOKEN = 'test-bot-token';
const sha256 = (value: string) => createHash('sha256').update(value).digest();

type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { language_code?: string };
    text?: string;
  };
};

type SentMessage = { chat_id: number; text: string };

function fakeTelegramServer() {
  const getUpdatesCalls: Array<{ offset?: string }> = [];
  const sentMessages: SentMessage[] = [];
  let pendingUpdates: TelegramUpdate[] = [];

  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (
      req.method === 'GET' &&
      url.pathname === `/bot${BOT_TOKEN}/getUpdates`
    ) {
      const offset = url.searchParams.get('offset') ?? undefined;
      getUpdatesCalls.push({ offset });
      const offsetNum = offset ? Number(offset) : undefined;
      const result =
        offsetNum === undefined
          ? pendingUpdates
          : pendingUpdates.filter((u) => u.update_id >= offsetNum);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, result }));
      return;
    }

    if (
      req.method === 'POST' &&
      url.pathname === `/bot${BOT_TOKEN}/sendMessage`
    ) {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        sentMessages.push(JSON.parse(raw) as SentMessage);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, result: { message_id: 1 } }));
      });
      return;
    }

    res.statusCode = 404;
    res.end();
  });

  return {
    server,
    getUpdatesCalls,
    sentMessages,
    setUpdates: (updates: TelegramUpdate[]) => {
      pendingUpdates = updates;
    },
  };
}

describe('telegram link & poller', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let app: NestExpressApplication;
  let worker: INestApplicationContext;
  let boss: PgBoss;
  let poll: () => Promise<void>;
  const telegram = fakeTelegramServer();

  beforeAll(async () => {
    await new Promise<void>((resolve) =>
      telegram.server.listen(0, '127.0.0.1', resolve),
    );
    const base = `http://127.0.0.1:${(telegram.server.address() as AddressInfo).port}`;

    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });

    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('TELEGRAM_BOT_TOKEN', BOT_TOKEN);
    vi.stubEnv('TELEGRAM_API_BASE', base);
    vi.stubEnv('TELEGRAM_POLL_TIMEOUT', '0');

    vi.resetModules();
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.js');
    const { PG_BOSS } = await import('../src/boss/boss.constants.js');
    const { WorkerModule } = await import('../src/worker.module.js');
    const { TelegramPollerService } =
      await import('../src/integrations/telegram/telegram-poller.service.js');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PG_BOSS)
      .useValue(fakeBoss())
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>({
      bufferLogs: true,
    });
    configureApp(app);
    await app.init();

    worker = await NestFactory.createApplicationContext(WorkerModule, {
      logger: false,
    });
    boss = worker.get<PgBoss>(PG_BOSS);
    const poller = worker.get(TelegramPollerService);
    poll = () => poller.poll();
  }, 120_000);

  afterAll(async () => {
    await worker?.close();
    await app?.close();
    await pool?.end();
    await stopPostgres?.();
    await new Promise<void>((resolve) =>
      telegram.server.close(() => resolve()),
    );
    vi.unstubAllEnvs();
  }, 120_000);

  let userId: string;
  let token: string;

  beforeEach(async () => {
    await pool.query('TRUNCATE users, service_poller CASCADE');
    telegram.setUpdates([]);
    telegram.getUpdatesCalls.length = 0;
    telegram.sentMessages.length = 0;

    userId = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [userId, `${userId}@example.com`],
    );
    token = signJwt({ sub: userId }, process.env.JWT_SECRET!);
  });

  it('lists todoist and telegram in GET /connections', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/connections')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body).toEqual(
      expect.arrayContaining([
        { provider: 'todoist', connected: false, needsReauth: false },
        { provider: 'telegram', connected: false, needsReauth: false },
      ]),
    );
  });

  it('returns 404 for telegram on /start and /callback', async () => {
    await request(app.getHttpServer())
      .post('/api/connections/telegram/start')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    await request(app.getHttpServer())
      .get('/api/connections/telegram/callback')
      .expect(404);
  });

  it('requires authentication on POST /connections/telegram/code', async () => {
    await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .expect(401);
  });

  it('creates a one-time hashed code and replaces it when requested again', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    expect(first.body).toMatchObject({
      code: expect.any(String),
      expiresAt: expect.any(String),
    });
    const firstExpires = Date.parse(first.body.expiresAt);
    expect(firstExpires).toBeGreaterThan(Date.now() + 9 * 60_000);

    const rows1 = await pool.query<{ code_hash: Buffer }>(
      'SELECT code_hash FROM telegram_link_code WHERE user_id = $1',
      [userId],
    );
    expect(rows1.rows).toHaveLength(1);
    expect(rows1.rows[0]!.code_hash).toEqual(sha256(first.body.code));

    const second = await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    expect(second.body.code).not.toBe(first.body.code);
    const rows2 = await pool.query<{ code_hash: Buffer }>(
      'SELECT code_hash FROM telegram_link_code WHERE user_id = $1',
      [userId],
    );
    expect(rows2.rows).toHaveLength(1);
    expect(rows2.rows[0]!.code_hash).toEqual(sha256(second.body.code));

    // Old code must not link.
    telegram.setUpdates([
      {
        update_id: 100,
        message: {
          message_id: 1,
          chat: { id: 999, type: 'private' },
          text: `/start ${first.body.code}`,
        },
      },
    ]);
    await poll();
    const connAfterOld = await pool.query(
      'SELECT 1 FROM service_connection WHERE user_id = $1',
      [userId],
    );
    expect(connAfterOld.rows).toHaveLength(0);
  });

  it('links chat_id on /start <code>, deletes the code, advances offset, and blocks re-code with 409', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    telegram.setUpdates([
      {
        update_id: 42,
        message: {
          message_id: 7,
          chat: { id: 777888999, type: 'private' },
          from: { language_code: 'fr' },
          text: `/start ${res.body.code}`,
        },
      },
    ]);

    await poll();

    const codes = await pool.query(
      'SELECT 1 FROM telegram_link_code WHERE user_id = $1',
      [userId],
    );
    expect(codes.rows).toHaveLength(0);

    const conns = await pool.query<{
      provider: string;
      external_account_id: string | null;
      access_token_enc: Buffer | null;
    }>(
      'SELECT provider, external_account_id, access_token_enc FROM service_connection WHERE user_id = $1',
      [userId],
    );
    expect(conns.rows).toEqual([
      {
        provider: 'telegram',
        external_account_id: '777888999',
        access_token_enc: null,
      },
    ]);

    const poller = await pool.query<{ cursor: { offset: number } }>(
      "SELECT cursor FROM service_poller WHERE provider = 'telegram'",
    );
    expect(poller.rows[0]?.cursor).toEqual({ offset: 43 });

    expect(telegram.sentMessages).toEqual([
      {
        chat_id: 777888999,
        text: 'Votre compte AREA est maintenant lié à ce chat Telegram.',
      },
    ]);

    const listRes = await request(app.getHttpServer())
      .get('/api/connections')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(listRes.body).toContainEqual({
      provider: 'telegram',
      connected: true,
      needsReauth: false,
    });

    await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .set('Authorization', `Bearer ${token}`)
      .expect(409);

    // Next poll sends offset=43.
    await poll();
    expect(telegram.getUpdatesCalls.at(-1)?.offset).toBe('43');

    // Disconnecting removes the connection and allows generating a new code.
    await request(app.getHttpServer())
      .delete('/api/connections/telegram')
      .set('Authorization', `Bearer ${token}`)
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
  });

  it('ignores expired codes while still advancing the poller offset', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    await pool.query(
      "UPDATE telegram_link_code SET expires_at = now() - interval '1 minute' WHERE user_id = $1",
      [userId],
    );

    telegram.setUpdates([
      {
        update_id: 55,
        message: {
          message_id: 1,
          chat: { id: 12345, type: 'private' },
          text: `/start ${res.body.code}`,
        },
      },
    ]);

    await poll();

    const conns = await pool.query(
      'SELECT 1 FROM service_connection WHERE user_id = $1',
      [userId],
    );
    expect(conns.rows).toHaveLength(0);

    const poller = await pool.query<{ cursor: { offset: number } }>(
      "SELECT cursor FROM service_poller WHERE provider = 'telegram'",
    );
    expect(poller.rows[0]?.cursor).toEqual({ offset: 56 });
  });

  it('refuses linking a chat_id that is already linked to another user', async () => {
    const otherUserId = randomUUID();
    await pool.query(
      'INSERT INTO users (id, email, email_verified_at) VALUES ($1, $2, now())',
      [otherUserId, `${otherUserId}@example.com`],
    );
    await pool.query(
      "INSERT INTO service_connection (user_id, provider, external_account_id) VALUES ($1, 'telegram', '888777')",
      [otherUserId],
    );

    const res = await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    telegram.setUpdates([
      {
        update_id: 60,
        message: {
          message_id: 1,
          chat: { id: 888777, type: 'private' },
          from: { language_code: 'en' },
          text: `/start ${res.body.code}`,
        },
      },
    ]);

    await poll();

    const conns = await pool.query(
      "SELECT 1 FROM service_connection WHERE user_id = $1 AND provider = 'telegram'",
      [userId],
    );
    expect(conns.rows).toHaveLength(0);
    expect(telegram.sentMessages).toEqual([
      {
        chat_id: 888777,
        text: 'This Telegram chat is already linked to another AREA account.',
      },
    ]);
  });

  it('registers telegram.poll as an exclusive pg-boss queue and processes jobs', async () => {
    const queue = await boss.getQueue(TELEGRAM_POLL_QUEUE);
    expect(queue).toMatchObject({ policy: 'exclusive' });

    const schedules = await boss.getSchedules();
    expect(
      schedules.filter(
        (s) => s.name === TELEGRAM_POLL_QUEUE && s.cron === '* * * * *',
      ),
    ).toHaveLength(1);

    const res = await request(app.getHttpServer())
      .post('/api/connections/telegram/code')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    telegram.setUpdates([
      {
        update_id: 70,
        message: {
          message_id: 2,
          chat: { id: 555666, type: 'private' },
          from: { language_code: 'en' },
          text: `/start ${res.body.code}`,
        },
      },
    ]);

    await boss.send(TELEGRAM_POLL_QUEUE, {}, { singletonKey: 'telegram' });
    const linked = await until(async () => {
      const { rows } = await pool.query<{ external_account_id: string }>(
        "SELECT external_account_id FROM service_connection WHERE user_id = $1 AND provider = 'telegram'",
        [userId],
      );
      return rows[0]?.external_account_id;
    });
    expect(linked).toBe('555666');
  }, 15_000);
});
