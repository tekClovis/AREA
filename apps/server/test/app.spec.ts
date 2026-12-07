import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ConfigModule.forRoot validates when app.module is evaluated: stub first, then import
// fresh, with app.ts from the same module graph.
async function start(
  env: Record<string, string>,
): Promise<NestExpressApplication> {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.resetModules();
  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/app.js');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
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

  it('refuses to start on an invalid environment', async () => {
    await expect(start({ LOG_LEVEL: 'loud' })).rejects.toThrow(/LOG_LEVEL/);
  });
});
