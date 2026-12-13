import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { request } from './contract';
import { startApp } from './start-app';

describe('catalogue', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApp();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  it('serves the catalogue at /about.json without a token', async () => {
    const res = await request(app.getHttpServer()).get('/about.json');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      version: 1,
      services: [
        {
          id: 'todoist',
          name: { en: 'Todoist', fr: 'Todoist' },
          actions: [],
          reactions: [],
        },
        {
          id: 'telegram',
          name: { en: 'Telegram', fr: 'Telegram' },
          actions: [],
          reactions: [],
        },
      ],
    });
  });

  it('is not under /api', async () => {
    const res = await request(app.getHttpServer()).get('/api/about.json');

    expect(res.status).toBe(404);
  });

  it('keeps /api on the other routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/openapi.json');

    expect(res.status).toBe(200);
  });

  it('declares /about.json in the OpenAPI document, without security', async () => {
    const res = await request(app.getHttpServer()).get('/api/openapi.json');
    const operation = (
      res.body as {
        paths: Record<
          string,
          { get?: { responses: object; security?: unknown } }
        >;
      }
    ).paths['/about.json']?.get;

    expect(operation?.responses).toHaveProperty('200');
    expect(operation?.security).toBeUndefined();
  });
});
