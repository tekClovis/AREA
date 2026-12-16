import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { userIdentity, users } from '../db/schema';
import { ProblemException } from '../openapi/problem.schemas';
import type { MeDto } from './me.schemas';

@Injectable()
export class MeService {
  constructor(@Inject(DRIZZLE_DB) private readonly db: Database) {}

  async get(userId: string): Promise<MeDto> {
    const [row] = await this.db
      .select({
        email: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
        googleSubject: userIdentity.subject,
      })
      .from(users)
      .leftJoin(
        userIdentity,
        and(
          eq(userIdentity.userId, users.id),
          eq(userIdentity.provider, 'google'),
        ),
      )
      .where(eq(users.id, userId));
    // The token outlived its user (account deleted): signed out, like a bad token.
    if (!row) throw new ProblemException('unauthorized');
    return {
      email: row.email,
      emailConfirmed: row.emailVerifiedAt !== null,
      googleLinked: row.googleSubject !== null,
    };
  }
}
