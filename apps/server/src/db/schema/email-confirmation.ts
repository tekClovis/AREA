import {
  customType,
  index,
  pgTable,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './users';

// drizzle-orm/pg-core has no bytea column.
export const bytea = customType<{ data: Buffer }>({
  dataType: () => 'bytea',
});

// Only the SHA-256 of the token is stored (database.md, single-use secrets).
export const emailConfirmation = pgTable(
  'email_confirmation',
  {
    tokenHash: bytea('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('email_confirmation_user_idx').on(t.userId)],
);
