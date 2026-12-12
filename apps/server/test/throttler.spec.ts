import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { request } from './contract';
import { startPostgres } from './postgres';

describe('auth throttling', () => {
  let app: NestExpressApplication;
  let stopPostgres: () => Promise<void>;

  beforeAll(async () => {
    const postgres = await startPostgres();
    stopPostgres = postgres.stop;

    // ConfigModule validates its environment when imported.
    vi.stubEnv('DATABASE_URL', postgres.url);
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('SMTP_URL', 'smtp://localhost:1025');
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
    await stopPostgres?.();
    vi.unstubAllEnvs();
  }, 120_000);

  it('allows 10 requests per minute and rejects the 11th', async () => {
    const responses = [];

    // All requests use the same endpoint and the same client IP.
    for (let i = 0; i < 10; i++) {
      const response = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({});

      responses.push(response);
    }

    // The requests reach the endpoint and fail only validation.
    for (const response of responses) {
      expect(response.status).toBe(400);
    }

    // The 11th request must be rejected by ThrottlerGuard.
    const blocked = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({});

    expect(blocked.status).toBe(429);
    expect(blocked.headers['content-type']).toMatch(
      /application\/problem\+json/,
    );
    expect(blocked.body.type).toBe('/errors/rate-limited');
  });
});
