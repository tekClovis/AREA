import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { fakeBoss } from './fake-boss';

// No database in unit tests: the pool never connects and the migrator is a stub.
vi.mock('drizzle-orm/node-postgres/migrator', () => ({ migrate: vi.fn() }));

// Same setup as main.ts: AppModule (+ extra test controllers) and configureApp.
// ConfigModule.forRoot validates when app.module is first evaluated: stub, then import.
export async function startApp(
  controllers: Type[] = [],
): Promise<NestExpressApplication> {
  vi.stubEnv('LOG_LEVEL', 'silent');
  vi.stubEnv('DATABASE_URL', 'postgres://area:pw@localhost:5432/area');
  vi.stubEnv('SMTP_URL', 'smtp://mailpit:1025');
  vi.stubEnv('MAIL_FROM', 'AREA <no-reply@area.localhost>');
  vi.stubEnv('WEB_URL', 'http://localhost:8081');
  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/app.js');
  const { PG_BOSS } = await import('../src/boss/boss.constants.js');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers,
  })
    .overrideProvider(PG_BOSS)
    .useValue(fakeBoss())
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bufferLogs: true,
  });
  configureApp(app);
  await app.init();
  return app;
}
