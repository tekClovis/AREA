import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { sql } from 'drizzle-orm';
import { fromDrizzle, type PgBoss } from 'pg-boss';
import { PG_BOSS } from '../boss/boss.constants';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { users } from '../db/schema';
import { ProblemException } from '../openapi/problem.schemas';
import {
  CONFIRMATION_QUEUE,
  type ConfirmationJob,
  createConfirmationQueue,
} from './confirmation.queue';
import type { Locale } from './locale';

const UNIQUE_VIOLATION = '23505';

// Drizzle wraps the driver error: the code sits on the error or its cause.
function isUniqueViolation(err: unknown): boolean {
  for (
    let e = err;
    typeof e === 'object' && e !== null;
    e = (e as { cause?: unknown }).cause
  ) {
    if ((e as { code?: unknown }).code === UNIQUE_VIOLATION) return true;
  }
  return false;
}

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
    try {
      // User and job commit together: no account without its mail, no mail without its account.
      return await this.db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ email, passwordHash })
          .returning({ id: users.id, email: users.email });
        if (!user) throw new Error('Insert returned no row');
        const job: ConfirmationJob = { userId: user.id, locale };
        await this.boss.send(CONFIRMATION_QUEUE, job, {
          db: fromDrizzle(tx, sql),
          singletonKey: user.id,
        });
        return user;
      });
    } catch (err) {
      // The unique index on lower(email) is the only arbiter, so concurrent registers cannot both win.
      if (isUniqueViolation(err)) throw new ProblemException('email-taken');
      throw err;
    }
  }
}
