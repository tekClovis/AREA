import { HealthIndicatorService } from '@nestjs/terminus';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Database } from '../db/db.module';
import { DatabaseHealthIndicator } from './database.health';
import { HEARTBEAT_MAX_AGE_MS, withTimeout } from './health.constants';
import { WorkerHealthIndicator } from './worker.health';

describe('DatabaseHealthIndicator', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports up when SELECT 1 succeeds', async () => {
    const db = {
      execute: vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }),
    } as unknown as Database;
    const indicator = new DatabaseHealthIndicator(
      db,
      new HealthIndicatorService(),
    );

    await expect(indicator.isHealthy()).resolves.toEqual({
      database: { status: 'up' },
    });
  });

  it('reports down with reason unavailable and hides query errors', async () => {
    const db = {
      execute: vi
        .fn()
        .mockRejectedValue(
          new Error('password authentication failed for postgres://secret'),
        ),
    } as unknown as Database;
    const indicator = new DatabaseHealthIndicator(
      db,
      new HealthIndicatorService(),
    );

    const result = await indicator.isHealthy();
    expect(result).toEqual({
      database: { status: 'down', reason: 'unavailable' },
    });
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('reports down with reason timeout when the query hangs', async () => {
    vi.useFakeTimers();
    const db = {
      execute: vi.fn(() => new Promise(() => {})),
    } as unknown as Database;
    const indicator = new DatabaseHealthIndicator(
      db,
      new HealthIndicatorService(),
    );

    const pending = indicator.isHealthy();
    await vi.advanceTimersByTimeAsync(500);
    await expect(pending).resolves.toEqual({
      database: { status: 'down', reason: 'timeout' },
    });
  });
});

describe('WorkerHealthIndicator', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function mockDb(rowsOrError: unknown[] | Error): Database {
    const limit =
      rowsOrError instanceof Error
        ? vi.fn().mockRejectedValue(rowsOrError)
        : vi.fn().mockResolvedValue(rowsOrError);
    const where = vi.fn(() => ({ limit }));
    const from = vi.fn(() => ({ where }));
    const select = vi.fn(() => ({ from }));
    return { select } as unknown as Database;
  }

  it('reports up when the heartbeat is fresh', async () => {
    const now = new Date('2026-01-01T00:01:00.000Z');
    const beatAt = new Date(now.getTime() - 30_000);
    const indicator = new WorkerHealthIndicator(
      mockDb([{ beatAt, dbNow: now }]),
      new HealthIndicatorService(),
    );

    await expect(indicator.isHealthy()).resolves.toEqual({
      'hook runner': { status: 'up' },
    });
  });

  it('reports down with reason missing when no heartbeat row exists', async () => {
    const indicator = new WorkerHealthIndicator(
      mockDb([]),
      new HealthIndicatorService(),
    );

    await expect(indicator.isHealthy()).resolves.toEqual({
      'hook runner': { status: 'down', reason: 'missing' },
    });
  });

  it('reports down with reason stale when the heartbeat is too old', async () => {
    const now = new Date('2026-01-01T00:05:00.000Z');
    const beatAt = new Date(now.getTime() - HEARTBEAT_MAX_AGE_MS - 1);
    const indicator = new WorkerHealthIndicator(
      mockDb([{ beatAt, dbNow: now }]),
      new HealthIndicatorService(),
    );

    await expect(indicator.isHealthy()).resolves.toEqual({
      'hook runner': { status: 'down', reason: 'stale' },
    });
  });

  it('reports down with reason unavailable when the query fails', async () => {
    const indicator = new WorkerHealthIndicator(
      mockDb(new Error('connection reset')),
      new HealthIndicatorService(),
    );

    await expect(indicator.isHealthy()).resolves.toEqual({
      'hook runner': { status: 'down', reason: 'unavailable' },
    });
  });

  it('reports down with reason timeout when the query hangs', async () => {
    vi.useFakeTimers();
    const limit = vi.fn(() => new Promise(() => {}));
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit }) }) }),
    } as unknown as Database;
    const indicator = new WorkerHealthIndicator(
      db,
      new HealthIndicatorService(),
    );

    const pending = indicator.isHealthy();
    await vi.advanceTimersByTimeAsync(500);
    await expect(pending).resolves.toEqual({
      'hook runner': { status: 'down', reason: 'timeout' },
    });
  });
});

describe('withTimeout', () => {
  it('clears the timer when the promise resolves early', async () => {
    vi.useFakeTimers();
    await expect(withTimeout(Promise.resolve('ok'), 500)).resolves.toBe('ok');
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});
