import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { bytea } from './email-confirmation';
import { users } from './users';

// One row per redirect: Google login (#44), service connect (#46) or Google link from settings. Only the SHA-256 of
// `state` is stored; the callback deletes the row as it reads it (database.md, single-use secrets).
export const oauthState = pgTable(
  'oauth_state',
  {
    stateHash: bytea('state_hash').primaryKey(),
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'cascade',
    }),
    purpose: text('purpose', { enum: ['login', 'connect', 'link'] }).notNull(),
    provider: text('provider').notNull(),
    client: text('client', { enum: ['web', 'mobile'] }).notNull(),
    // PKCE, server ↔ provider.
    codeVerifier: text('code_verifier').notNull(),
    // PKCE S256, mobile app ↔ server; mobile login only.
    appCodeChallenge: text('app_code_challenge'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('oauth_state_user_idx').on(t.userId),
    check(
      'oauth_state_purpose_check',
      sql`${t.purpose} IN ('login', 'connect', 'link')`,
    ),
    check('oauth_state_client_check', sql`${t.client} IN ('web', 'mobile')`),
    check(
      'oauth_state_user_check',
      sql`(${t.purpose} = 'login') = (${t.userId} IS NULL)`,
    ),
    check(
      'oauth_state_challenge_check',
      sql`(${t.purpose} = 'login' AND ${t.client} = 'mobile') = (${t.appCodeChallenge} IS NOT NULL)`,
    ),
  ],
);
