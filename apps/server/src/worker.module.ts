import { Module } from '@nestjs/common';
import { BossModule } from './boss/boss.module';
import { ConfigModule } from './config/config.module';
import { loggerModule } from './config/logger';
import { DbModule } from './db/db.module';
import { HeartbeatService } from './health/heartbeat.service';

// No DbMigrationModule: the API owns migrations, the worker only uses the schema.
@Module({
  imports: [
    ConfigModule,
    DbModule,
    loggerModule,
    BossModule.forRoot({ supervise: true, schedule: true }),
  ],
  providers: [HeartbeatService],
})
export class WorkerModule {}
