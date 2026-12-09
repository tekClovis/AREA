import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';

// Same setup as main.ts: AppModule (+ extra test controllers) and configureApp.
// ConfigModule.forRoot validates when app.module is first evaluated: stub, then import.
export async function startApp(
  controllers: Type[] = [],
): Promise<NestExpressApplication> {
  vi.stubEnv('LOG_LEVEL', 'silent');
  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/app.js');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers,
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bufferLogs: true,
  });
  configureApp(app);
  await app.init();
  return app;
}
