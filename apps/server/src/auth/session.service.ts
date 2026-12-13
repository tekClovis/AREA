import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { refreshToken, users } from '../db/schema';
import { ProblemException } from '../openapi/problem.schemas';
import { REFRESH_TTL_SECONDS } from './channel';
import { createToken, hashToken } from './confirmation-token';

export type Session = { accessToken: string; refreshToken: string };

@Injectable()
export class SessionService implements OnModuleInit {
  // Verified against when there is no real hash, so an unknown email costs as long as a wrong password.
  // Hashed at startup: a failure stops the app instead of failing every later login.
  private dummyHash!: string;

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    private readonly jwt: JwtService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hash(randomBytes(32).toString('base64'));
  }

  async login(email: string, password: string): Promise<Session> {
    const [user] = await this.db
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`);
    const valid = await verify(user?.passwordHash ?? this.dummyHash, password);
    if (!user?.passwordHash || !valid) {
      throw new ProblemException('invalid-credentials');
    }
    // Only after the password matched: otherwise this would tell who has an account.
    if (!user.emailVerifiedAt)
      throw new ProblemException('email-not-confirmed');
    return this.issue(this.db, user.id);
  }

  // Single use: the delete is the claim, so of two concurrent refreshes one gets the row,
  // the other waits on it and then finds nothing (database.md, single-use secrets).
  async refresh(token: string): Promise<Session> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .delete(refreshToken)
        .where(
          and(
            eq(refreshToken.tokenHash, hashToken(token)),
            gt(refreshToken.expiresAt, sql`now()`),
          ),
        )
        .returning({ userId: refreshToken.userId });
      if (!row) throw new ProblemException('invalid-token');
      return this.issue(tx, row.userId);
    });
  }

  // Idempotent: an unknown, expired or missing token has nothing left to revoke.
  async logout(token: string | undefined): Promise<void> {
    if (token === undefined) return;
    await this.db
      .delete(refreshToken)
      .where(eq(refreshToken.tokenHash, hashToken(token)));
  }

  private async issue(
    db: Pick<Database, 'insert'>,
    userId: string,
  ): Promise<Session> {
    const { token, hash: tokenHash } = createToken();
    await db.insert(refreshToken).values({
      tokenHash,
      userId,
      expiresAt: sql`now() + ${REFRESH_TTL_SECONDS} * interval '1 second'`,
    });
    return {
      accessToken: await this.jwt.signAsync({ sub: userId }),
      refreshToken: token,
    };
  }
}
