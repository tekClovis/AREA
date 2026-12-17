import { Inject, Injectable } from '@nestjs/common';
import { and, eq, exists, isNotNull, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { userIdentity, users } from '../db/schema';
import { ProblemException } from '../openapi/problem.schemas';
import { GOOGLE_PROVIDER } from './google-auth.service';
import type { MeDto } from './me.schemas';

@Injectable()
export class MeService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  async get(userId: string): Promise<MeDto> {
    const [row] = await this.db
      .select({
        email: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
        hasPassword: sql<boolean>`${users.passwordHash} IS NOT NULL`,
        googleSubject: userIdentity.subject,
      })
      .from(users)
      .leftJoin(
        userIdentity,
        and(
          eq(userIdentity.userId, users.id),
          eq(userIdentity.provider, GOOGLE_PROVIDER),
        ),
      )
      .where(eq(users.id, userId));
    // The token outlived its user (account deleted): signed out, like a bad token.
    if (!row) throw new ProblemException('unauthorized');
    return {
      email: row.email,
      emailConfirmed: row.emailVerifiedAt !== null,
      googleLinked: row.googleSubject !== null,
      hasPassword: row.hasPassword,
    };
  }

  // Idempotent; refused when Google is the only way in (no password), as that would lock
  // the account out. One statement, so a concurrent change cannot slip between check and delete.
  async unlinkGoogle(userId: string): Promise<void> {
    const isGoogle = and(
      eq(userIdentity.userId, userId),
      eq(userIdentity.provider, GOOGLE_PROVIDER),
    );
    const deleted = await this.db
      .delete(userIdentity)
      .where(
        and(
          isGoogle,
          exists(
            this.db
              .select({ id: users.id })
              .from(users)
              .where(and(eq(users.id, userId), isNotNull(users.passwordHash))),
          ),
        ),
      )
      .returning({ id: userIdentity.id });
    if (deleted.length > 0) return;
    const [kept] = await this.db
      .select({ id: userIdentity.id })
      .from(userIdentity)
      .where(isGoogle);
    if (kept) throw new ProblemException('last-sign-in-method');
  }
}
