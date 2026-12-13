import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { bytea } from './email-confirmation';
import { users } from './users';

// One per provider per user; reconnecting updates the row in place (database.md §4).
// Tokens are AES-256-GCM blobs from TokenCipher, never plaintext.
export const serviceConnection = pgTable(
  'service_connection',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // No CHECK: the integrations registry validates it, so a new service needs no migration.
    provider: text('provider').notNull(),
    // Telegram chat_id only.
    externalAccountId: text('external_account_id'),
    // NULL for Telegram.
    accessTokenEnc: bytea('access_token_enc'),
    // NULL if the provider issues none.
    refreshTokenEnc: bytea('refresh_token_enc'),
    accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }),
    needsReauth: boolean('needs_reauth').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    unique('service_connection_user_id_provider_key').on(t.userId, t.provider),
    // The bot poller routes by chat_id.
    index('service_connection_telegram_idx')
      .on(t.externalAccountId)
      .where(sql`${t.provider} = 'telegram'`),
  ],
);
