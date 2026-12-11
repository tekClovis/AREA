import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PgBoss } from 'pg-boss';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startPostgres } from './postgres';

describe('BossModule', () => {
  let stopPostgres: () => Promise<void>;
  let pool: Pool;
  let app: INestApplication;
  let boss: PgBoss;
  let closed = false;

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;
    pool = new Pool({ connectionString: postgres.url });
    // ConfigModule validates when evaluated: stub first, then import fresh.
    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.resetModules();
    const { ConfigModule } = await import('../src/config/config.module.js');
    const { BossModule } = await import('../src/boss/boss.module.js');
    const { PG_BOSS } = await import('../src/boss/boss.constants.js');
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule,
        BossModule.forRoot({ supervise: true, schedule: true }),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    boss = app.get<PgBoss>(PG_BOSS);
  }, 120_000);

  afterAll(async () => {
    if (!closed) await app?.close();
    await pool?.end();
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  it('starts pg-boss on the app database', async () => {
    await expect(boss.getQueues()).resolves.toBeInstanceOf(Array);

    const { rows } = await pool.query<{ ns: string | null }>(
      "SELECT to_regnamespace('pgboss')::text AS ns",
    );
    expect(rows[0]?.ns).toBe('pgboss');
  });

  it('stops pg-boss on close', async () => {
    // A send to an existing queue works while running, so a later rejection can only come from stop.
    await boss.createQueue('x');
    await expect(boss.send('x', {})).resolves.toEqual(expect.any(String));

    await app.close();
    closed = true;

    await expect(boss.send('x', {})).rejects.toThrow();
  });

  it('does not connect before init', async () => {
    // A closed port: any connection attempt would fail the test.
    vi.stubEnv('DATABASE_URL', 'postgres://x:x@127.0.0.1:1/x');
    vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
    vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
    vi.stubEnv('WEB_URL', 'http://localhost:8081');
    vi.resetModules();
    const { ConfigModule } = await import('../src/config/config.module.js');
    const { BossModule } = await import('../src/boss/boss.module.js');
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule,
        BossModule.forRoot({ supervise: false, schedule: false }),
      ],
    }).compile();
    const idle = moduleRef.createNestApplication();

    await expect(idle.close()).resolves.toBeUndefined();
  });
});
