import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { and, eq, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { PG_BOSS } from '../boss/boss.constants';
import { safeError } from '../config/safe-error';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { hookSubscription, serviceConnection, workflow } from '../db/schema';
import { HOOK_TICK_CRON, HOOK_TICK_QUEUE } from './hook.constants';
import {
  createHookPollQueue,
  HOOK_POLL_QUEUE,
  hookPollJob,
} from './hook-poll.queue';

// Jobs per insert: one round trip per batch, not per subscription.
const BATCH = 500;

@Injectable()
export class HookTickService implements OnApplicationBootstrap {
  private readonly logger = new Logger(HookTickService.name);

  constructor(
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(DRIZZLE_DB) private readonly db: Database,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.boss.createQueue(HOOK_TICK_QUEUE, {
      policy: 'exclusive',
      retryLimit: 0,
    });
    await createHookPollQueue(this.boss);
    await this.boss.schedule(HOOK_TICK_QUEUE, HOOK_TICK_CRON);
    await this.boss.work(HOOK_TICK_QUEUE, async () => {
      try {
        await this.tick();
      } catch (err) {
        this.logger.warn(safeError(err), 'Hook tick failed');
        throw err;
      }
    });
  }

  // Finds due, enabled, non-telegram subscriptions whose connection is valid (database.md §5).
  async tick(): Promise<number> {
    const due = await this.db
      .select({ id: hookSubscription.id })
      .from(hookSubscription)
      .innerJoin(workflow, eq(workflow.id, hookSubscription.workflowId))
      .leftJoin(
        serviceConnection,
        and(
          eq(serviceConnection.userId, workflow.userId),
          eq(serviceConnection.provider, hookSubscription.provider),
        ),
      )
      .where(
        and(
          lte(hookSubscription.nextRunAt, sql`now()`),
          eq(workflow.enabled, true),
          sql`${hookSubscription.provider} IS DISTINCT FROM 'telegram'`,
          or(
            isNull(hookSubscription.provider),
            and(
              isNotNull(serviceConnection.id),
              eq(serviceConnection.needsReauth, false),
            ),
          ),
        ),
      );

    for (let i = 0; i < due.length; i += BATCH)
      await this.boss.insert(
        HOOK_POLL_QUEUE,
        due.slice(i, i + BATCH).map(({ id }) => hookPollJob(id)),
      );
    return due.length;
  }
}
