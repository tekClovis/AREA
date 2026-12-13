import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

// One-time code returned by POST /connections/telegram/code (docs/architecture/api.md §2).
export class TelegramLinkCodeDto extends createZodDto(
  z.object({
    code: z.string(),
    expiresAt: z.iso.datetime(),
  }),
) {}
