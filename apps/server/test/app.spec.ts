import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { request } from './contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBoss } from './fake-boss';

// No database in unit tests: the pool never connects and the migrator is a stub.
const migrate = vi.hoisted(() => vi.fn());
vi.mock('drizzle-orm/node-postgres/migrator', () => ({ migrate }));

// ConfigModule.forRoot validates when app.module is evaluated: stub first, then import
// fresh, with app.ts from the same module graph.
async function start(
  env: Record<string, string | undefined>,
): Promise<NestExpressApplication> {
  if (!('DATABASE_URL' in env)) {
    vi.stubEnv('DATABASE_URL', 'postgres://area:pw@localhost:5432/area');
  }
  vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
  vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
  vi.stubEnv('WEB_URL', 'http://localhost:8081');
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.resetModules();
  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/app.js');
  const { PG_BOSS } = await import('../src/boss/boss.constants.js');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(PG_BOSS)
    .useValue(fakeBoss())
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bufferLogs: true,
  });
  configureApp(app);
  await app.init();
  return app;
}

describe('app', () => {
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  it('sends helmet security headers', async () => {
    app = await start({ LOG_LEVEL: 'silent' });

    const res = await request(app.getHttpServer()).get('/api/unknown');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('trusts X-Forwarded-For only from TRUSTED_PROXY', async () => {
    app = await start({ LOG_LEVEL: 'silent', TRUSTED_PROXY: '10.0.0.1' });

    const trust = app.getHttpAdapter().getInstance().get('trust proxy fn');
    expect(trust('10.0.0.1', 0)).toBe(true);
    expect(trust('10.0.0.2', 0)).toBe(false);
  });

  it('runs the migrations before the app is ready', async () => {
    migrate.mockClear();
    app = await start({ LOG_LEVEL: 'silent' });

    expect(migrate).toHaveBeenCalledOnce();
    expect(migrate).toHaveBeenCalledWith(expect.anything(), {
      migrationsFolder: expect.stringMatching(/apps[\\/]server[\\/]drizzle$/),
    });
  });

  it('refuses to start on an invalid environment', async () => {
    await expect(start({ LOG_LEVEL: 'loud' })).rejects.toThrow(/LOG_LEVEL/);
  });

  it('refuses to start without DATABASE_URL', async () => {
    await expect(start({ DATABASE_URL: undefined })).rejects.toThrow(
      /DATABASE_URL/,
    );
  });
});
