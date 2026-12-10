import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';

// The contract every client is generated from (docs/architecture/api.md §5).
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('AREA')
    .setVersion('0.0.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'bearer',
    )
    .addCookieAuth(
      'refresh_token',
      { type: 'apiKey', in: 'cookie' },
      'refreshCookie',
    )
    .build();
  return cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, config, {
      // operationId = method name, so Orval emits `register`, not `authControllerRegister`.
      operationIdFactory: (_controllerKey, methodKey) => methodKey,
    }),
  );
}

// Serves GET /api/openapi.json and Swagger UI at /api/docs; call after the global prefix is set.
export function setupOpenApi(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, buildOpenApiDocument(app), {
    jsonDocumentUrl: 'api/openapi.json',
    raw: ['json'],
  });
}
