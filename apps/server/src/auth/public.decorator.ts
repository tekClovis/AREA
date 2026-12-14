import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';

export const IS_PUBLIC_KEY = 'isPublic';
// Read and removed by buildOpenApiDocument, which declares the guard on every other operation.
export const PUBLIC_EXTENSION = 'x-public';

// Opts a route or controller out of the global access-token guard (docs/architecture/api.md §2, 🔓).
export const Public = (): ClassDecorator & MethodDecorator =>
  applyDecorators(
    SetMetadata(IS_PUBLIC_KEY, true),
    ApiExtension(PUBLIC_EXTENSION, true),
  );
