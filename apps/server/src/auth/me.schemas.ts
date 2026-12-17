import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

// The signed-in account, for the settings pages (docs/architecture/api.md §2).
export class MeDto extends createZodDto(
  z.object({
    email: z.string(),
    emailConfirmed: z.boolean(),
    googleLinked: z.boolean(),
    // False for a Google-only account: unlinking Google would lock it out.
    hasPassword: z.boolean(),
  }),
) {}
