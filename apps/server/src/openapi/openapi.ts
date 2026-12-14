import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  getSchemaPath,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { PUBLIC_EXTENSION } from '../auth/public.decorator';
import { PROBLEM_CONTENT_TYPE, problemDto } from './problem.schemas';

// Every OpenAPI method: an @All/@Head/@Options route is guarded too and must say so.
const METHODS = [
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
] as const;

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']> & {
  [PUBLIC_EXTENSION]?: true;
};

// JwtAuthGuard covers every operation not marked @Public(): declare its scheme and 401 here,
// once, so no protected route can forget them (docs/architecture/api.md §5).
function declareGuard(document: OpenAPIObject): OpenAPIObject {
  const unauthorized = {
    description: '',
    content: {
      [PROBLEM_CONTENT_TYPE]: {
        schema: { $ref: getSchemaPath(problemDto('unauthorized')) },
      },
    },
  };
  for (const item of Object.values(document.paths)) {
    for (const method of METHODS) {
      const op: Operation | undefined = item[method];
      if (!op) continue;
      if (op[PUBLIC_EXTENSION]) {
        delete op[PUBLIC_EXTENSION];
        continue;
      }
      op.security = [{ bearer: [] }];
      op.responses['401'] = unauthorized;
    }
  }
  return document;
}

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
    declareGuard(
      SwaggerModule.createDocument(app, config, {
        // operationId = method name, so Orval emits `register`, not `authControllerRegister`.
        operationIdFactory: (_controllerKey, methodKey) => methodKey,
        extraModels: [problemDto('unauthorized')],
      }),
    ),
  );
}

// Serves GET /api/openapi.json and Swagger UI at /api/docs; call after the global prefix is set.
export function setupOpenApi(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, buildOpenApiDocument(app), {
    jsonDocumentUrl: 'api/openapi.json',
    raw: ['json'],
  });
}
