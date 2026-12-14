import { index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { bytea } from './email-confirmation';
import { users } from './users';

// Only the SHA-256 of the token is stored; a refresh deletes it and inserts its successor
// (database.md, single-use secrets).
export const refreshToken = pgTable(
  'refresh_token',
  {
    tokenHash: bytea('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index('refresh_token_user_idx').on(t.userId)],
);
