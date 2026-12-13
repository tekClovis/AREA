import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { Env } from './config/env';
import { setupOpenApi } from './openapi/openapi';

// Shared by main.ts and the tests, so both run the same HTTP setup.
export function configureApp(app: NestExpressApplication): void {
  app.useLogger(app.get(Logger));
  app.use(helmet());
  // Only the web container's X-Forwarded-* is trusted (docs/architecture/api.md §1).
  const proxy = app
    .get<ConfigService<Env, true>>(ConfigService)
    .get('TRUSTED_PROXY', { infer: true });
  app.set('trust proxy', proxy ?? false);
  // GET /about.json is the one route outside /api (docs/architecture/api.md §1).
  app.setGlobalPrefix('api', { exclude: ['about.json'] });
  setupOpenApi(app);
}
