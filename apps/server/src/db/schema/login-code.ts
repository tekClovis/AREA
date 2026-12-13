import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { bytea } from './email-confirmation';
import { users } from './users';

// Short-lived one-time code returned to mobile (`area://callback?code=`) after Google OIDC (#44).
export const loginCode = pgTable(
  'login_code',
  {
    codeHash: bytea('code_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeChallenge: text('code_challenge').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('login_code_user_idx').on(t.userId)],
);
