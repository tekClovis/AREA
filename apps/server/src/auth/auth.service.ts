import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { fromDrizzle, type PgBoss } from 'pg-boss';
import { PG_BOSS } from '../boss/boss.constants';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { emailConfirmation, users } from '../db/schema';
import { ProblemException } from '../openapi/problem.schemas';
import {
  CONFIRMATION_QUEUE,
  type ConfirmationJob,
  createConfirmationQueue,
  MAIL_COOLDOWN_SECONDS,
} from './confirmation.queue';
import { hashToken } from './confirmation-token';
import type { Locale } from './locale';

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(PG_BOSS) private readonly boss: PgBoss,
  ) {}

  // Not onModuleInit: BossModule starts pg-boss there, and sibling order is not guaranteed.
  async onApplicationBootstrap(): Promise<void> {
    await createConfirmationQueue(this.boss);
  }

  async register(
    email: string,
    password: string,
    locale: Locale,
  ): Promise<{ id: string; email: string }> {
    const passwordHash = await hash(password);
    // User and job commit together: no account without its mail, no mail without its account.
    const user = await this.db.transaction(async (tx) => {
      // One statement, so concurrent registers cannot both win. An unconfirmed account is
      // taken over (nobody can squat an address they cannot confirm); a confirmed one is left alone.
      // Raw: drizzle's onConflictDoUpdate target only takes columns, not the lower(email) index expression.
      const { rows } = await tx.execute<{ id: string; email: string }>(sql`
        INSERT INTO users (email, password_hash) VALUES (${email}, ${passwordHash})
        ON CONFLICT ((lower(email))) DO UPDATE
          SET password_hash = excluded.password_hash, email = excluded.email, updated_at = now()
          WHERE users.email_verified_at IS NULL
        RETURNING id, email`);
      const row = rows[0];
      if (!row) return undefined;
      // Earlier links stay: confirm needs the current password, so they only confirm the last one set.
      // Same slot as resend: about one mail per account per minute, so register cannot flood an inbox.
      const job: ConfirmationJob = { userId: row.id, locale };
      await this.boss.send(CONFIRMATION_QUEUE, job, {
        db: fromDrizzle(tx, sql),
        singletonKey: row.id,
        singletonSeconds: MAIL_COOLDOWN_SECONDS,
      });
      return row;
    });
    if (!user) throw new ProblemException('email-taken');
    return user;
  }

  // The password too: an unconfirmed account can be re-registered by anyone, so the
  // link alone must not confirm it.
  async confirm(token: string, password: string): Promise<void> {
    const tokenHash = hashToken(token);
    const [pending] = await this.db
      .select({
        userId: emailConfirmation.userId,
        passwordHash: users.passwordHash,
      })
      .from(emailConfirmation)
      .innerJoin(users, eq(users.id, emailConfirmation.userId))
      .where(
        and(
          eq(emailConfirmation.tokenHash, tokenHash),
          gt(emailConfirmation.expiresAt, sql`now()`),
        ),
      );
    if (!pending) throw new ProblemException('invalid-token');
    // Outside any transaction: no lock is held while hashing. The link stays usable on a miss.
    if (
      !pending.passwordHash ||
      !(await verify(pending.passwordHash, password))
    ) {
      throw new ProblemException('invalid-credentials');
    }
    await this.db.transaction(async (tx) => {
      // NO KEY UPDATE, not UPDATE: the worker's email_confirmation insert takes FOR KEY SHARE on the
      // user row (FK check), which FOR UPDATE conflicts with: that deadlocked against the worker.
      // Lock order users, then email_confirmation; register locks only users, so the two cannot deadlock.
      // Also serialises confirm against any later password change.
      await tx.execute(
        sql`SELECT 1 FROM users WHERE id = ${pending.userId} FOR NO KEY UPDATE`,
      );
      // Single use: the delete is the claim. It also fails if the password changed since the check.
      const { rows } = await tx.execute<{ user_id: string }>(sql`
        DELETE FROM email_confirmation ec USING users u
        WHERE ec.token_hash = ${tokenHash} AND ec.expires_at > now()
          AND u.id = ec.user_id AND u.password_hash = ${pending.passwordHash}
        RETURNING ec.user_id`);
      const row = rows[0];
      if (!row) throw new ProblemException('invalid-token');
      await tx
        .update(users)
        .set({ emailVerifiedAt: sql`now()` })
        .where(and(eq(users.id, row.user_id), isNull(users.emailVerifiedAt)));
    });
  }

  // Always queues, so the answer and its timing never reveal whether the account exists.
  async resend(email: string, locale: Locale): Promise<void> {
    const [user] = await this.db
      .select({ id: users.id, emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`);
    const pending = user && !user.emailVerifiedAt ? user.id : null;
    const job: ConfirmationJob = { userId: pending, locale };
    // Same key and slot as register: a mail already waiting absorbs the repeat, and the slot caps
    // about one mail per account per minute so resends cannot be used to spam an address.
    // Others get a fresh key, no slot (they mail nobody).
    await this.boss.send(
      CONFIRMATION_QUEUE,
      job,
      pending
        ? {
            singletonKey: pending,
            singletonSeconds: MAIL_COOLDOWN_SECONDS,
          }
        : { singletonKey: randomUUID() },
    );
  }
}
