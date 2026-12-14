import type { PgBoss } from 'pg-boss';
import { vi } from 'vitest';

// Apart from start-app.ts: importing that registers its migrator mock, which would replace app.spec's own.
// No database: pg-boss never connects.
export function fakeBoss(): Pick<
  PgBoss,
  'start' | 'stop' | 'on' | 'createQueue' | 'send'
> {
  return {
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    on: vi.fn().mockReturnThis(),
    createQueue: vi.fn().mockResolvedValue(undefined),
    send: vi.fn().mockResolvedValue(null),
  };
}
