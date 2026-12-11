import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class RegisterDto extends createZodDto(
  z.object({
    email: z.email(),
    password: z.string().min(12).max(128),
  }),
) {}

export class RegisterResponseDto extends createZodDto(
  z.object({ id: z.uuid(), email: z.string() }),
) {}
