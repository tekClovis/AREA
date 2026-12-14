import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, sql } from 'drizzle-orm';
import { safeError } from '../config/safe-error';
import { TokenCipher } from '../crypto/token-cipher';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { serviceConnection } from '../db/schema';
import type { Provider } from '../integrations/provider';
import { PROVIDERS } from './connections.service';
import { providerCredentials } from './credentials';
import { OAuth2Error, refreshAccessToken, type TokenSet } from './oauth2';

// An access token that expires within this many seconds is refreshed before use
// (database.md §4).
export const REFRESH_MARGIN_SECONDS = 60;

// A refresh holds a pooled connection while it waits on the provider (up to oauth2.ts's
// 10 s timeout): capped per process so a slow provider cannot take the pool (pg's default is 10).
export const MAX_CONCURRENT_REFRESHES = 3;

// The lifetime assumed for a refreshed token whose answer has no `expires_in`: short, so a
// token that expires is renewed rather than sent until the provider's 401 flags it.
export const ASSUMED_LIFETIME_SECONDS = 300;

// The refresh-token refusals that mean the grant is dead: RFC 6749's, and GitHub's, which
// answers 200 with `bad_refresh_token`.
const DEAD_GRANT_CODES: ReadonlySet<string> = new Set([
  'invalid_grant',
  'bad_refresh_token',
]);

// Why a connection cannot give a token. `needs_reauth` is also a node error code
// (ADR 0007): the user must reconnect.
export class ConnectionError extends Error {
  constructor(readonly code: 'not_connected' | 'needs_reauth') {
    super(`Connection unavailable: ${code}`);
    this.name = 'ConnectionError';
  }
}

type Row = {
  id: string;
  accessTokenEnc: Buffer | null;
  refreshTokenEnc: Buffer | null;
  needsReauth: boolean;
  expiring: boolean;
  expired: boolean;
};

type Outcome = { token: string } | { reauth: true };

// What the hooks and the nodes call to get a usable access token (api.md has no route
// for it: the session never reaches a provider).
@Injectable()
export class ConnectionTokens {
  private readonly logger = new Logger(ConnectionTokens.name);
  private refreshing = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(PROVIDERS) private readonly providers: readonly Provider[],
    private readonly cipher: TokenCipher,
    private readonly config: ConfigService,
  ) {}

  // Refreshes first when the token is about to expire. Throws ConnectionError when the user
  // must reconnect (the row is then flagged, and the tick skips its subscriptions: database.md
  // §5); any other error is transient and leaves the connection as it was.
  async accessToken(userId: string, providerId: string): Promise<string> {
    const provider = this.providers.find((p) => p.id === providerId);
    if (!provider) throw new ConnectionError('not_connected');

    const row = await this.read(this.db, userId, provider.id);
    if (
      row?.accessTokenEnc &&
      !row.needsReauth &&
      row.expired &&
      !row.refreshTokenEnc
    ) {
      // Expired with nothing to renew it: the provider would only answer 401 (ADR 0007).
      await this.flag(this.db, row.id);
      throw new ConnectionError('needs_reauth');
    }
    const ready = this.usable(row);
    if (ready !== undefined) return ready;

    const outcome = await this.limited(() => this.refresh(userId, provider));
    // Thrown outside the transaction: inside, it would roll the flag back.
    if ('reauth' in outcome) throw new ConnectionError('needs_reauth');
    return outcome.token;
  }

  // The stored token, when it can be used as it is; undefined when a refresh is due.
  // Without a refresh token there is nothing to refresh with: a token about to expire is
  // still used (accessToken flags one already expired).
  private usable(row: Row | undefined): string | undefined {
    if (!row?.accessTokenEnc) throw new ConnectionError('not_connected');
    if (row.needsReauth) throw new ConnectionError('needs_reauth');
    return row.expiring && row.refreshTokenEnc
      ? undefined
      : this.cipher.decrypt(row.accessTokenEnc);
  }

  // One refresh at a time per connection: a provider that rotates refresh tokens refuses the
  // second use of the old one, which would flag a healthy connection. The row lock makes the
  // later caller wait, then find the fresh token.
  private async refresh(userId: string, provider: Provider): Promise<Outcome> {
    // Set once the provider has answered: it may have retired the old refresh token already.
    let fresh = undefined as { rowId: string; tokens: TokenSet } | undefined;
    try {
      return await this.transaction(userId, provider, (rowId, tokens) => {
        fresh = { rowId, tokens };
      });
    } catch (error) {
      if (!fresh) throw error;
      // The rollback dropped the new tokens: losing them would flag a healthy connection at
      // the next refresh, so they are stored again outside the transaction.
      this.logger.error(
        { provider: provider.id, error: safeError(error) },
        'Storing refreshed tokens failed; retrying outside the transaction',
      );
      await this.store(this.db, fresh.rowId, fresh.tokens);
      return { token: fresh.tokens.accessToken };
    }
  }

  private transaction(
    userId: string,
    provider: Provider,
    refreshed: (rowId: string, tokens: TokenSet) => void,
  ): Promise<Outcome> {
    return this.db.transaction(async (tx) => {
      const row = await this.read(tx, userId, provider.id, true);
      const ready = this.usable(row);
      if (ready !== undefined) return { token: ready };

      let tokens;
      try {
        tokens = await refreshAccessToken(
          provider.connect,
          providerCredentials(this.config, provider),
          this.cipher.decrypt(row!.refreshTokenEnc!),
        );
      } catch (error) {
        if (
          !(error instanceof OAuth2Error) ||
          !DEAD_GRANT_CODES.has(error.code)
        ) {
          // The provider is down or answered off-spec: nothing says the grant is dead.
          this.logger.warn(
            { provider: provider.id, error: safeError(error) },
            'Token refresh failed',
          );
          throw error;
        }
        await this.flag(tx, row!.id);
        this.logger.warn(
          { provider: provider.id },
          'Refresh token refused; the connection needs reauthorisation',
        );
        return { reauth: true };
      }

      refreshed(row!.id, tokens);
      await this.store(tx, row!.id, tokens);
      return { token: tokens.accessToken };
    });
  }

  // At most MAX_CONCURRENT_REFRESHES at once; a finished one hands its slot to the next waiting.
  private async limited<T>(run: () => Promise<T>): Promise<T> {
    if (this.refreshing < MAX_CONCURRENT_REFRESHES) this.refreshing++;
    else await new Promise<void>((resolve) => this.waiting.push(resolve));
    try {
      return await run();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.refreshing--;
    }
  }

  private async store(
    executor: Pick<Database, 'update'>,
    rowId: string,
    tokens: TokenSet,
  ): Promise<void> {
    await executor
      .update(serviceConnection)
      .set({
        accessTokenEnc: this.cipher.encrypt(tokens.accessToken),
        // A rotated refresh token replaces the old one; otherwise the old one stays valid.
        ...(tokens.refreshToken === undefined
          ? {}
          : { refreshTokenEnc: this.cipher.encrypt(tokens.refreshToken) }),
        // The token refreshed had an expiry: a missing `expires_in` does not mean it has none.
        accessExpiresAt: sql`now() + ${tokens.expiresIn ?? ASSUMED_LIFETIME_SECONDS} * interval '1 second'`,
      })
      .where(eq(serviceConnection.id, rowId));
  }

  private async flag(
    executor: Pick<Database, 'update'>,
    rowId: string,
  ): Promise<void> {
    await executor
      .update(serviceConnection)
      .set({ needsReauth: true })
      .where(eq(serviceConnection.id, rowId));
  }

  // `expiring` is computed by the database, so the margin uses the clock that wrote the expiry.
  private async read(
    executor: Pick<Database, 'select'>,
    userId: string,
    provider: string,
    lock = false,
  ): Promise<Row | undefined> {
    const query = executor
      .select({
        id: serviceConnection.id,
        accessTokenEnc: serviceConnection.accessTokenEnc,
        refreshTokenEnc: serviceConnection.refreshTokenEnc,
        needsReauth: serviceConnection.needsReauth,
        expiring: sql<boolean>`${serviceConnection.accessExpiresAt} IS NOT NULL
          AND ${serviceConnection.accessExpiresAt} <= now() + ${REFRESH_MARGIN_SECONDS} * interval '1 second'`,
        expired: sql<boolean>`${serviceConnection.accessExpiresAt} IS NOT NULL
          AND ${serviceConnection.accessExpiresAt} <= now()`,
      })
      .from(serviceConnection)
      .where(
        and(
          eq(serviceConnection.userId, userId),
          eq(serviceConnection.provider, provider),
        ),
      );
    const [row] = await (lock ? query.for('update') : query);
    return row;
  }
}
