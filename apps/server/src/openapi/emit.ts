// `npm run openapi`: writes the contract to argv[2] without listening; CI diffs the result.
import './emit-env';
import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../app.module';
import { configureApp } from '../app';
import { buildOpenApiDocument } from './openapi';

async function emit(): Promise<void> {
  const out = process.argv[2];
  if (!out) throw new Error('usage: emit <out.json>');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    abortOnError: false,
  });
  configureApp(app);
  writeFileSync(out, `${JSON.stringify(buildOpenApiDocument(app), null, 2)}\n`);
  await app.close();
}

// logger is off: print why it failed, or CI would only see the exit code.
emit().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
