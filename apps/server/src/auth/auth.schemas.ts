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

export class ConfirmDto extends createZodDto(
  z.object({
    token: z.string().min(1).max(128),
    password: z.string().min(1).max(128),
  }),
) {}

export class ResendDto extends createZodDto(z.object({ email: z.email() })) {}
