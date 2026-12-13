import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import type { JsonObject } from './workflows';

// Shared poller cursor for services with a single bot/stream update feed (database.md §5).
export const servicePoller = pgTable('service_poller', {
  provider: text('provider').primaryKey(),
  cursor: jsonb('cursor').$type<JsonObject>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
