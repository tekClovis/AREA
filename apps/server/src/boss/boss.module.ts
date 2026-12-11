import {
  Global,
  Inject,
  Logger,
  Module,
  type BeforeApplicationShutdown,
  type DynamicModule,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PgBoss } from 'pg-boss';
import type { Env } from '../config/env';
import { PG_BOSS } from './boss.constants';

export interface BossOptions {
  supervise: boolean;
  schedule: boolean;
}

@Global()
@Module({})
export class BossModule implements OnModuleInit, BeforeApplicationShutdown {
  private started = false;

  constructor(@Inject(PG_BOSS) private readonly boss: PgBoss) {}

  static forRoot(options: BossOptions): DynamicModule {
    return {
      module: BossModule,
      providers: [
        {
          provide: PG_BOSS,
          inject: [ConfigService],
          useFactory: (config: ConfigService<Env, true>) => {
            const logger = new Logger(BossModule.name);
            const boss = new PgBoss({
              connectionString: config.get('DATABASE_URL', { infer: true }),
              ...options,
            });
            // Prevent an unhandled 'error' event from crashing the process.
            boss.on('error', (err) => {
              logger.error(err, 'Unexpected pg-boss error');
            });
            return boss;
          },
        },
      ],
      exports: [PG_BOSS],
    };
  }

  // Not in the factory: building the app (e.g. the openapi emit) must not need a database.
  async onModuleInit(): Promise<void> {
    await this.boss.start();
    this.started = true;
  }

  // Before, not on, application shutdown: the job in flight may still need the db pool, which DbModule closes in onApplicationShutdown.
  async beforeApplicationShutdown(): Promise<void> {
    if (!this.started) return;
    // Give up on running jobs before compose's 10 s SIGKILL; an unfinished job expires and is retried.
    await this.boss.stop({ graceful: true, timeout: 8000 });
  }
}
