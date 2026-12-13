import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type HealthIndicatorResult,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { sql } from 'drizzle-orm';
import { safeError } from '../config/safe-error';
import { DRIZZLE_DB } from '../db/db.constants';
import type { Database } from '../db/db.module';
import {
  HEALTH_CHECK_TIMEOUT_MS,
  HealthTimeoutError,
  withTimeout,
} from './health.constants';

@Injectable()
export class DatabaseHealthIndicator {
  private readonly logger = new Logger(DatabaseHealthIndicator.name);

  constructor(
    @Inject(DRIZZLE_DB) private readonly db: Database,
    private readonly healthIndicator: HealthIndicatorService,
  ) {}

  async isHealthy(): Promise<HealthIndicatorResult> {
    const indicator = this.healthIndicator.check('database');
    try {
      await withTimeout(
        this.db.execute(sql`SELECT 1`),
        HEALTH_CHECK_TIMEOUT_MS,
      );
      return indicator.up();
    } catch (err) {
      const reason =
        err instanceof HealthTimeoutError ? 'timeout' : 'unavailable';
      this.logger.warn(safeError(err), `Database health check ${reason}`);
      return indicator.down({ reason });
    }
  }
}
