import {
  Global,
  Inject,
  Logger,
  Module,
  type BeforeApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PgBoss } from 'pg-boss';
import type { Env } from '../config/env';
import { PG_BOSS } from './boss.constants';

@Global()
@Module({
  providers: [
    {
      provide: PG_BOSS,
      inject: [ConfigService],
      useFactory: async (config: ConfigService<Env, true>) => {
        const logger = new Logger(BossModule.name);
        const boss = new PgBoss({
          connectionString: config.get('DATABASE_URL', { infer: true }),
        });
        // Prevent an unhandled 'error' event from crashing the process.
        boss.on('error', (err) => {
          logger.error(err, 'Unexpected pg-boss error');
        });
        await boss.start();
        return boss;
      },
    },
  ],
  exports: [PG_BOSS],
})
export class BossModule implements BeforeApplicationShutdown {
  constructor(@Inject(PG_BOSS) private readonly boss: PgBoss) {}

  // Before, not on, application shutdown: the job in flight may still need the db pool, which DbModule closes in onApplicationShutdown.
  async beforeApplicationShutdown(): Promise<void> {
    // Give up on running jobs before compose's 10 s SIGKILL; an unfinished job expires and is retried.
    await this.boss.stop({ graceful: true, timeout: 8000 });
  }
}
