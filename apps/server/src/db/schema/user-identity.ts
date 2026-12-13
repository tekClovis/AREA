import { pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { users } from './users';

// Links an external OIDC identity (Google `sub`) to a local user (database.md §3, #44).
export const userIdentity = pgTable(
  'user_identity',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    subject: text('subject').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    unique('user_identity_provider_subject_key').on(t.provider, t.subject),
    unique('user_identity_user_id_provider_key').on(t.userId, t.provider),
  ],
);
