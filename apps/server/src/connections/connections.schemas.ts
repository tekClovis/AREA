import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

// One per registered provider, connected or not (docs/architecture/api.md §2).
export class ConnectionDto extends createZodDto(
  z.object({
    provider: z.string(),
    connected: z.boolean(),
    needsReauth: z.boolean(),
  }),
) {}

// The provider's authorization URL: the client navigates there itself, since a redirect
// cannot carry the Bearer token.
export class StartConnectionResponseDto extends createZodDto(
  z.object({ url: z.url() }),
) {}
