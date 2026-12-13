import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { bytea } from './email-confirmation';
import { users } from './users';

// One-time code to link a Telegram chat via `/start <code>` (#49).
// Only the SHA-256 of the code is stored; one live code per user (database.md §3).
export const telegramLinkCode = pgTable('telegram_link_code', {
  codeHash: bytea('code_hash').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
