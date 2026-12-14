import { sql } from 'drizzle-orm';
import { check, pgTable, smallint, timestamp } from 'drizzle-orm/pg-core';

export const workerHeartbeat = pgTable(
  'worker_heartbeat',
  {
    id: smallint('id').primaryKey().default(1),
    beatAt: timestamp('beat_at', { withTimezone: true }).notNull(),
  },
  // One row: the worker upserts it, the health check reads it.
  (t) => [check('worker_heartbeat_single_row', sql`${t.id} = 1`)],
);
