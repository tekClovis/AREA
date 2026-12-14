import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { PG_BOSS } from '../boss/boss.constants';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { workerHeartbeat } from '../db/schema';

export const HEARTBEAT_QUEUE = 'worker.heartbeat';
export const HEARTBEAT_CRON = '* * * * *';

@Injectable()
export class HeartbeatService implements OnApplicationBootstrap {
  private readonly logger = new Logger(HeartbeatService.name);

  constructor(
    @Inject(PG_BOSS) private readonly boss: PgBoss,
    @Inject(DRIZZLE_DB) private readonly db: Database,
  ) {}

  // Not onModuleInit: BossModule starts pg-boss there, and sibling order is not guaranteed.
  async onApplicationBootstrap(): Promise<void> {
    // Idempotent in pg-boss 12, so workers racing to start are safe.
    await this.boss.createQueue(HEARTBEAT_QUEUE, {
      policy: 'exclusive',
      retryLimit: 0,
    });
    await this.boss.schedule(HEARTBEAT_QUEUE, HEARTBEAT_CRON);
    // A failed beat must propagate so pg-boss marks the job failed; the next cron tick retries.
    // pg-boss emits no 'error' event for a failed job, so log it here before rethrowing.
    await this.boss.work(HEARTBEAT_QUEUE, async () => {
      try {
        await this.beat();
      } catch (err) {
        this.logger.warn(err, 'Heartbeat failed');
        throw err;
      }
    });
  }

  // The database clock, not this process's, so the health check compares like with like.
  async beat(): Promise<void> {
    await this.db
      .insert(workerHeartbeat)
      .values({ id: 1, beatAt: sql`now()` })
      .onConflictDoUpdate({
        target: workerHeartbeat.id,
        set: { beatAt: sql`now()` },
      });
  }
}
