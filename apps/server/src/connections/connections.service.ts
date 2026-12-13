import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gt, sql } from 'drizzle-orm';
import { createToken, hashToken } from '../auth/confirmation-token';
import { safeError } from '../config/safe-error';
import { TokenCipher } from '../crypto/token-cipher';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { oauthState, serviceConnection } from '../db/schema';
import type { OAuth2Connect, Provider } from '../integrations/provider';
import { ProblemException } from '../openapi/problem.schemas';
import { CONNECT_STATE_TTL_SECONDS } from './connect-state';
import type { ConnectionDto } from './connections.schemas';
import {
  buildAuthorizationUrl,
  type ClientCredentials,
  createPkce,
  exchangeCode,
  revokeToken,
} from './oauth2';

// The registered providers; tests replace it with a fake one.
export const PROVIDERS = Symbol('PROVIDERS');

// The `?error=` keys a callback sends back to the web app (docs/architecture/api.md §4).
export type CallbackError =
  'invalid-state' | 'access-denied' | 'provider-error';

export type CallbackQuery = { state?: string; code?: string; error?: string };

@Injectable()
export class ConnectionsService {
  private readonly logger = new Logger(ConnectionsService.name);
  private readonly webUrl: string;

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(PROVIDERS) private readonly providers: readonly Provider[],
    private readonly cipher: TokenCipher,
    // Untyped: provider credentials live under env names the providers declare.
    private readonly config: ConfigService,
  ) {
    // Validated by env.ts, without a trailing slash.
    this.webUrl = config.getOrThrow<string>('WEB_URL');
  }

  async list(userId: string): Promise<ConnectionDto[]> {
    const rows = await this.db
      .select({
        provider: serviceConnection.provider,
        needsReauth: serviceConnection.needsReauth,
      })
      .from(serviceConnection)
      .where(eq(serviceConnection.userId, userId));
    const byProvider = new Map(rows.map((r) => [r.provider, r]));
    return this.providers.map(({ id }) => ({
      provider: id,
      connected: byProvider.has(id),
      needsReauth: byProvider.get(id)?.needsReauth ?? false,
    }));
  }

  // Returns the provider URL and the `state` the caller binds to the browser with a cookie.
  async start(
    userId: string,
    providerId: string,
  ): Promise<{ url: string; state: string }> {
    const provider = this.findOAuth2(providerId);
    const credentials = this.credentials(provider.connect, provider.id);
    const { token: state, hash: stateHash } = createToken();
    const pkce = createPkce();
    await this.db.insert(oauthState).values({
      stateHash,
      userId,
      purpose: 'connect',
      provider: provider.id,
      // Web only in the MVP (api.md §2).
      client: 'web',
      codeVerifier: pkce.verifier,
      expiresAt: sql`now() + ${CONNECT_STATE_TTL_SECONDS} * interval '1 second'`,
    });
    const url = buildAuthorizationUrl(
      provider.connect,
      credentials.clientId,
      this.redirectUri(provider),
      state,
      pkce.challenge,
    );
    return { url, state };
  }

  // Never throws for the provider's or the browser's faults: the answer is a redirect to
  // the web app, with `?error=<key>` on failure (api.md §2).
  async callback(
    providerId: string,
    query: CallbackQuery,
    cookieState: string | undefined,
  ): Promise<string> {
    const provider = this.findOAuth2(providerId);
    const fail = (error: CallbackError) =>
      `${this.webUrl}/services?error=${error}`;

    // The cookie proves this browser started the flow (api.md §3).
    if (!query.state || query.state !== cookieState) {
      return fail('invalid-state');
    }
    // Single use: the delete is the claim (database.md, single-use secrets).
    const [flow] = await this.db
      .delete(oauthState)
      .where(
        and(
          eq(oauthState.stateHash, hashToken(query.state)),
          eq(oauthState.purpose, 'connect'),
          eq(oauthState.provider, provider.id),
          gt(oauthState.expiresAt, sql`now()`),
        ),
      )
      .returning({
        userId: oauthState.userId,
        codeVerifier: oauthState.codeVerifier,
      });
    if (!flow?.userId) return fail('invalid-state');
    if (query.error === 'access_denied') return fail('access-denied');
    if (query.error !== undefined || !query.code) {
      return fail('provider-error');
    }

    const credentials = this.credentials(provider.connect, provider.id);
    const tokens = await exchangeCode(
      provider.connect,
      credentials,
      this.redirectUri(provider),
      query.code,
      flow.codeVerifier,
    ).catch((error: unknown) => {
      // Name and codes only: a fetch error or response may echo the code.
      this.logger.warn(safeError(error), 'OAuth2 code exchange failed');
      return undefined;
    });
    if (!tokens) return fail('provider-error');

    const values = {
      accessTokenEnc: this.cipher.encrypt(tokens.accessToken),
      refreshTokenEnc:
        tokens.refreshToken === undefined
          ? null
          : this.cipher.encrypt(tokens.refreshToken),
      accessExpiresAt:
        tokens.expiresIn === undefined
          ? null
          : sql`now() + ${tokens.expiresIn} * interval '1 second'`,
      needsReauth: false,
    };
    // Reconnecting updates the row in place (database.md §4).
    await this.db
      .insert(serviceConnection)
      .values({ userId: flow.userId, provider: provider.id, ...values })
      .onConflictDoUpdate({
        target: [serviceConnection.userId, serviceConnection.provider],
        set: { ...values, updatedAt: sql`now()` },
      });
    return `${this.webUrl}/services`;
  }

  // Deletes first, then revokes best effort: a provider that is down never keeps tokens here.
  async disconnect(userId: string, providerId: string): Promise<void> {
    const provider = this.find(providerId);
    const [row] = await this.db
      .delete(serviceConnection)
      .where(
        and(
          eq(serviceConnection.userId, userId),
          eq(serviceConnection.provider, provider.id),
        ),
      )
      .returning({
        accessTokenEnc: serviceConnection.accessTokenEnc,
        refreshTokenEnc: serviceConnection.refreshTokenEnc,
      });
    if (!row) throw new ProblemException('not-found');

    if (provider.connect.kind !== 'oauth2') return;
    const { revocationUrl } = provider.connect;
    if (revocationUrl === undefined) return;
    try {
      // Revoking the refresh token also ends its access tokens (RFC 7009 §2.1).
      if (row.refreshTokenEnc) {
        await revokeToken(
          revocationUrl,
          this.credentials(provider.connect, provider.id),
          this.cipher.decrypt(row.refreshTokenEnc),
          'refresh_token',
        );
      } else if (row.accessTokenEnc) {
        await revokeToken(
          revocationUrl,
          this.credentials(provider.connect, provider.id),
          this.cipher.decrypt(row.accessTokenEnc),
          'access_token',
        );
      }
    } catch (error) {
      this.logger.warn(
        { provider: provider.id, error: safeError(error) },
        'Token revocation failed; the connection is deleted anyway',
      );
    }
  }

  // Unknown provider → 404 on every route (api.md §2).
  private find(providerId: string): Provider {
    const provider = this.providers.find((p) => p.id === providerId);
    if (!provider) throw new ProblemException('not-found');
    return provider;
  }

  // Unknown provider or non-OAuth2 provider → 404 on /start and /callback (api.md §2).
  private findOAuth2(
    providerId: string,
  ): Provider & { connect: OAuth2Connect } {
    const provider = this.find(providerId);
    if (provider.connect.kind !== 'oauth2') {
      throw new ProblemException('not-found');
    }
    return provider as Provider & { connect: OAuth2Connect };
  }

  // Web only in the MVP: the provider sends the browser back through the web app's nginx.
  private redirectUri(provider: Provider): string {
    return `${this.webUrl}/api/connections/${provider.id}/callback`;
  }

  // Read from the env names the provider declares; the message names the variable, never its value.
  private credentials(
    connect: OAuth2Connect,
    providerId: string,
  ): ClientCredentials {
    const { clientIdEnv, clientSecretEnv } = connect;
    const clientId = this.config.get<string>(clientIdEnv);
    const clientSecret = this.config.get<string>(clientSecretEnv);
    if (!clientId || !clientSecret) {
      throw new Error(
        `${clientIdEnv} and ${clientSecretEnv} must be set to connect ${providerId}`,
      );
    }
    return { clientId, clientSecret };
  }
}
