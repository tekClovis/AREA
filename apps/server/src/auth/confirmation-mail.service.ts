import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq, sql } from 'drizzle-orm';
import type { Transporter } from 'nodemailer';
import type { PgBoss } from 'pg-boss';
import { PG_BOSS } from '../boss/boss.constants';
import type { Env } from '../config/env';
import { type SafeError, safeError } from '../config/safe-error';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { emailConfirmation, users } from '../db/schema';
import { MAIL_TRANSPORT } from '../mail/mail.constants';
import { confirmationMail } from './confirmation-mail';
import {
  CONFIRMATION_QUEUE,
  type ConfirmationJob,
  createConfirmationQueue,
} from './confirmation.queue';
import { createToken } from './confirmation-token';

@Injectable()
export class ConfirmationMailService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ConfirmationMailService.name);

  constructor(
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(DRIZZLE_DB) private readonly db: Database,
    @Inject(MAIL_TRANSPORT) private readonly transport: Transporter,
    private readonly config: ConfigService<Env, true>,
  ) {}

  // Not onModuleInit: BossModule starts pg-boss there, and sibling order is not guaranteed.
  async onApplicationBootstrap(): Promise<void> {
    await createConfirmationQueue(this.boss);
    // A failure must propagate so pg-boss retries with backoff. The error carries the recipient and
    // pg-boss stores what is thrown in pgboss.job.output: log and rethrow only its codes.
    await this.boss.work<ConfirmationJob>(CONFIRMATION_QUEUE, async (jobs) => {
      for (const job of jobs) {
        let failure: SafeError | undefined;
        try {
          await this.send(job.data);
        } catch (err) {
          failure = safeError(err);
          this.logger.warn(
            { jobId: job.id, ...failure },
            'Confirmation mail failed',
          );
        }
        // Thrown outside the catch and without a `cause`: that would put the recipient back in the job output.
        if (failure)
          throw new Error(
            `Confirmation mail failed: ${failure.code ?? failure.name}`,
          );
      }
    });
  }

  async send({ userId, locale }: ConfirmationJob): Promise<void> {
    if (userId === null) return;
    const [user] = await this.db
      .select({ email: users.email, emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, userId));
    if (!user || user.emailVerifiedAt) return;

    const { token, hash } = createToken();
    // One live token per user: a resend replaces the previous link.
    await this.db.transaction(async (tx) => {
      await tx
        .delete(emailConfirmation)
        .where(eq(emailConfirmation.userId, userId));
      await tx.insert(emailConfirmation).values({
        tokenHash: hash,
        userId,
        expiresAt: sql`now() + interval '24 hours'`,
      });
    });
    const link = `${this.config.get('WEB_URL', { infer: true })}/confirm#token=${token}`;
    await this.transport.sendMail({
      to: user.email,
      ...confirmationMail(locale, link),
    });
  }
}
