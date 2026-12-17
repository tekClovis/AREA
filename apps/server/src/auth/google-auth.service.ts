import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { safeError } from '../config/safe-error';
import { createPkce, s256 } from '../connections/oauth2';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import {
  emailConfirmation,
  loginCode,
  oauthState,
  userIdentity,
  users,
} from '../db/schema';
import { ProblemException } from '../openapi/problem.schemas';
import { createToken, hashToken } from './confirmation-token';
import { type GoogleClaims, GoogleOidcClient } from './google-oidc';
import { STATE_TTL_SECONDS } from './oauth-redirect';
import { type Session, SessionService } from './session.service';

const DEFAULT_GOOGLE_ISSUER = 'https://accounts.google.com';
const LOGIN_CODE_TTL_SECONDS = 60;
export const GOOGLE_PROVIDER = 'google';
const MOBILE_RETURN_URL = 'area://callback';

export type LoginError =
  | 'invalid-state'
  | 'access-denied'
  | 'email-not-verified'
  | 'provider-error'
  | 'google-already-linked';

type Client = 'web' | 'mobile';

// Where a failed callback returns: sign-in (login, web or mobile), or settings (link).
type Origin = Client | 'settings';

type Linked = { ok: true; userId: string } | { ok: false; error: LoginError };

export type GoogleCallbackResult =
  | { kind: 'redirect'; location: string }
  | { kind: 'web-session'; location: string; session: Session };

@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);
  private readonly webUrl: string;
  private readonly oidc: GoogleOidcClient;

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    private readonly sessions: SessionService,
    private readonly config: ConfigService,
  ) {
    this.webUrl = config.getOrThrow<string>('WEB_URL');
    const issuer =
      config.get<string>('GOOGLE_OIDC_ISSUER') ?? DEFAULT_GOOGLE_ISSUER;
    this.oidc = new GoogleOidcClient(issuer);
  }

  start(
    client: Client,
    codeChallenge?: string,
  ): Promise<{ url: string; state: string }> {
    return this.begin(client, {
      purpose: 'login',
      userId: null,
      appCodeChallenge: client === 'mobile' ? (codeChallenge ?? null) : null,
    });
  }

  // Link from settings (web only): same redirect URI and callback as the web login, the
  // row carries who is linking.
  startLink(userId: string): Promise<{ url: string; state: string }> {
    return this.begin('web', {
      purpose: 'link',
      userId,
      appCodeChallenge: null,
    });
  }

  async callback(
    query: { state?: string; code?: string; error?: string },
    cookieState: string | undefined,
  ): Promise<GoogleCallbackResult> {
    if (!query.state || query.state !== cookieState) {
      return this.fail('web', 'invalid-state');
    }

    const [flow] = await this.db
      .delete(oauthState)
      .where(
        and(
          eq(oauthState.stateHash, hashToken(query.state)),
          inArray(oauthState.purpose, ['login', 'link']),
          eq(oauthState.provider, GOOGLE_PROVIDER),
          gt(oauthState.expiresAt, sql`now()`),
        ),
      )
      .returning({
        purpose: oauthState.purpose,
        userId: oauthState.userId,
        client: oauthState.client,
        codeVerifier: oauthState.codeVerifier,
        appCodeChallenge: oauthState.appCodeChallenge,
      });

    if (!flow) return this.fail('web', 'invalid-state');
    const origin: Origin = flow.purpose === 'link' ? 'settings' : flow.client;

    if (query.error === 'access_denied') {
      return this.fail(origin, 'access-denied');
    }
    if (query.error !== undefined || !query.code) {
      return this.fail(origin, 'provider-error');
    }

    const claims = await this.oidc
      .exchangeAndVerify({
        ...this.credentials(),
        // Sent again at the exchange: the one this flow's client started with.
        redirectUri: this.redirectUri(flow.client),
        code: query.code,
        codeVerifier: flow.codeVerifier,
      })
      .catch((err: unknown) => {
        this.logger.warn(safeError(err), 'Google OIDC exchange failed');
        return undefined;
      });
    if (!claims) return this.fail(origin, 'provider-error');

    if (flow.purpose === 'link') {
      // oauth_state_user_check gives every 'link' row a user.
      const error = await this.linkIdentity(flow.userId!, claims.sub);
      return error
        ? this.fail(origin, error)
        : {
            kind: 'redirect',
            location: `${this.webUrl}/settings?linked=google`,
          };
    }

    const linked = await this.resolveOrCreateUser(claims);
    if (!linked.ok) return this.fail(origin, linked.error);

    if (flow.client === 'mobile') {
      const { token: code, hash: codeHash } = createToken();
      await this.db.insert(loginCode).values({
        codeHash,
        userId: linked.userId,
        codeChallenge: flow.appCodeChallenge!,
        expiresAt: sql`now() + ${LOGIN_CODE_TTL_SECONDS} * interval '1 second'`,
      });
      return {
        kind: 'redirect',
        location: `${MOBILE_RETURN_URL}?code=${encodeURIComponent(code)}`,
      };
    }

    return {
      kind: 'web-session',
      location: `${this.webUrl}/`,
      session: await this.sessions.issue(this.db, linked.userId),
    };
  }

  async exchange(code: string, codeVerifier: string): Promise<Session> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .delete(loginCode)
        .where(
          and(
            eq(loginCode.codeHash, hashToken(code)),
            gt(loginCode.expiresAt, sql`now()`),
          ),
        )
        .returning({
          userId: loginCode.userId,
          codeChallenge: loginCode.codeChallenge,
        });
      if (!row || s256(codeVerifier) !== row.codeChallenge) {
        throw new ProblemException('invalid-token');
      }
      return this.sessions.issue(tx, row.userId);
    });
  }

  // Linking rule (database.md §3). Inserts DO NOTHING on a unique conflict and refuse
  // instead: a parallel callback won the race, or the matched user already has another
  // Google account. Either way a redirect, never a 500.
  private async resolveOrCreateUser(claims: GoogleClaims): Promise<Linked> {
    return this.db.transaction(async (tx) => {
      // 1. (provider, sub) known -> that user, even if the email changed at Google.
      const [known] = await tx
        .select({ userId: userIdentity.userId })
        .from(userIdentity)
        .where(
          and(
            eq(userIdentity.provider, GOOGLE_PROVIDER),
            eq(userIdentity.subject, claims.sub),
          ),
        );
      if (known) return { ok: true, userId: known.userId };

      // 2. Unverified email -> no user created, none linked.
      if (!claims.emailVerified || !claims.email) {
        return { ok: false, error: 'email-not-verified' };
      }

      // 3. The email matches a user -> link it; 4. else create a confirmed Google-only user.
      const [existing] = await tx
        .select({ id: users.id, emailVerifiedAt: users.emailVerifiedAt })
        .from(users)
        .where(sql`lower(${users.email}) = lower(${claims.email})`);
      const [created] = existing
        ? []
        : await tx
            .insert(users)
            .values({
              email: claims.email,
              passwordHash: null,
              emailVerifiedAt: sql`now()`,
            })
            .onConflictDoNothing()
            .returning({ id: users.id });
      const userId = existing?.id ?? created?.id;
      if (!userId) return { ok: false, error: 'provider-error' };

      const [linked] = await tx
        .insert(userIdentity)
        .values({ userId, provider: GOOGLE_PROVIDER, subject: claims.sub })
        .onConflictDoNothing()
        .returning({ id: userIdentity.id });
      if (!linked) return { ok: false, error: 'provider-error' };

      // An unconfirmed match becomes Google-only: whoever pre-registered the address keeps
      // no working password.
      if (existing && !existing.emailVerifiedAt) {
        await tx
          .update(users)
          .set({ emailVerifiedAt: sql`now()`, passwordHash: null })
          .where(eq(users.id, userId));
        await tx
          .delete(emailConfirmation)
          .where(eq(emailConfirmation.userId, userId));
      }
      return { ok: true, userId };
    });
  }

  // Link rule (database.md §3): the signed-in user proved both sides, so no email match and
  // no email_verified check. The insert's unique keys arbitrate; on a conflict, only this
  // very link (a relink) is a success: anything else is another user's sub, or this user's
  // other Google account.
  private async linkIdentity(
    userId: string,
    subject: string,
  ): Promise<'google-already-linked' | undefined> {
    const identity = { userId, provider: GOOGLE_PROVIDER, subject };
    const [inserted] = await this.db
      .insert(userIdentity)
      .values(identity)
      .onConflictDoNothing()
      .returning({ id: userIdentity.id });
    if (inserted) return undefined;
    const [same] = await this.db
      .select({ id: userIdentity.id })
      .from(userIdentity)
      .where(
        and(
          eq(userIdentity.userId, userId),
          eq(userIdentity.provider, GOOGLE_PROVIDER),
          eq(userIdentity.subject, subject),
        ),
      );
    return same ? undefined : 'google-already-linked';
  }

  private async begin(
    client: Client,
    row: {
      purpose: 'login' | 'link';
      userId: string | null;
      appCodeChallenge: string | null;
    },
  ): Promise<{ url: string; state: string }> {
    const { clientId } = this.credentials();
    const { token: state, hash: stateHash } = createToken();
    const pkce = createPkce();
    // Before the insert: a discovery failure leaves no orphan row.
    const url = await this.oidc.buildAuthorizationUrl({
      clientId,
      redirectUri: this.redirectUri(client),
      state,
      codeChallenge: pkce.challenge,
    });

    await this.db.insert(oauthState).values({
      ...row,
      stateHash,
      provider: GOOGLE_PROVIDER,
      client,
      codeVerifier: pkce.verifier,
      expiresAt: sql`now() + ${STATE_TTL_SECONDS} * interval '1 second'`,
    });
    return { url, state };
  }

  // Back to where the flow started; to web sign-in while the flow is still unknown.
  private fail(origin: Origin, error: LoginError): GoogleCallbackResult {
    const base = {
      mobile: MOBILE_RETURN_URL,
      web: `${this.webUrl}/sign-in`,
      settings: `${this.webUrl}/settings`,
    }[origin];
    return { kind: 'redirect', location: `${base}?error=${error}` };
  }

  // One per client, both registered at Google (api.md §3): mobile reaches the api directly.
  private redirectUri(client: Client): string {
    const name =
      client === 'web'
        ? 'GOOGLE_REDIRECT_URI_WEB'
        : 'GOOGLE_REDIRECT_URI_MOBILE';
    const uri = this.config.get<string>(name);
    if (!uri) throw new Error(`${name} must be set for Google login`);
    return uri;
  }

  private credentials(): { clientId: string; clientSecret: string } {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
      throw new Error(
        'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set for Google login',
      );
    }
    return { clientId, clientSecret };
  }
}
