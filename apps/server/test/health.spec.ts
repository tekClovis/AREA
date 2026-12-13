import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DRIZZLE_DB } from '../src/db/db.constants';
import type { Database } from '../src/db/db.module';
import { DatabaseHealthIndicator } from '../src/health/database.health';
import { WorkerHealthIndicator } from '../src/health/worker.health';
import { request } from './contract';
import { startApp } from './start-app';

describe('health', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApp();
  });

  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  it('returns 200 with terminus payload when all checks are up', async () => {
    const db = app.get<Database>(DRIZZLE_DB);
    vi.spyOn(db, 'execute').mockResolvedValueOnce(
      {} as Awaited<ReturnType<Database['execute']>>,
    );
    const worker = app.get(WorkerHealthIndicator);
    vi.spyOn(worker, 'isHealthy').mockResolvedValueOnce({
      'hook runner': { status: 'up' },
    });

    const res = await request(app.getHttpServer()).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      status: 'ok',
      info: {
        database: { status: 'up' },
        'hook runner': { status: 'up' },
      },
      error: {},
      details: {
        database: { status: 'up' },
        'hook runner': { status: 'up' },
      },
    });
  });

  it.each(['/api/health', '/api/health?probe=1', '/api/health/'])(
    'returns 503 with terminus body (not problem+json) on %s when a check is down',
    async (path) => {
      const db = app.get(DatabaseHealthIndicator);
      vi.spyOn(db, 'isHealthy').mockResolvedValueOnce({
        database: { status: 'down', reason: 'unavailable' },
      });
      const worker = app.get(WorkerHealthIndicator);
      vi.spyOn(worker, 'isHealthy').mockResolvedValueOnce({
        'hook runner': { status: 'up' },
      });

      const res = await request(app.getHttpServer()).get(path);

      expect(res.status).toBe(503);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.headers['content-type']).not.toContain('problem+json');
      expect(res.body).toEqual({
        status: 'error',
        info: {
          'hook runner': { status: 'up' },
        },
        error: {
          database: { status: 'down', reason: 'unavailable' },
        },
        details: {
          database: { status: 'down', reason: 'unavailable' },
          'hook runner': { status: 'up' },
        },
      });
    },
  );
});
