import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type HealthIndicatorResult,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { eq, sql } from 'drizzle-orm';
import { safeError } from '../config/safe-error';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import { workerHeartbeat } from '../db/schema';
import {
  HEALTH_CHECK_TIMEOUT_MS,
  HealthTimeoutError,
  HEARTBEAT_MAX_AGE_MS,
  withTimeout,
} from './health.constants';

@Injectable()
export class WorkerHealthIndicator {
  private readonly logger = new Logger(WorkerHealthIndicator.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    private readonly healthIndicator: HealthIndicatorService,
  ) {}

  async isHealthy(): Promise<HealthIndicatorResult> {
    const indicator = this.healthIndicator.check('hook runner');
    try {
      const rows = await withTimeout(
        this.db
          .select({
            beatAt: workerHeartbeat.beatAt,
            dbNow: sql<Date>`now()`,
          })
          .from(workerHeartbeat)
          .where(eq(workerHeartbeat.id, 1))
          .limit(1),
        HEALTH_CHECK_TIMEOUT_MS,
      );
      const row = rows[0];
      if (!row) {
        return indicator.down({ reason: 'missing' });
      }
      const ageMs =
        new Date(row.dbNow).getTime() - new Date(row.beatAt).getTime();
      if (ageMs > HEARTBEAT_MAX_AGE_MS) {
        return indicator.down({ reason: 'stale' });
      }
      return indicator.up();
    } catch (err) {
      const reason =
        err instanceof HealthTimeoutError ? 'timeout' : 'unavailable';
      this.logger.warn(safeError(err), `Worker health check ${reason}`);
      return indicator.down({ reason });
    }
  }
}
