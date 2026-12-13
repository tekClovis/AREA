// Form schemas for the auth endpoints. The bounds are those of the generated DTOs in
// @area/shared (RegisterDto, LoginDto, ConfirmDto); the types at the end break the build if a
// field is renamed there. Messages are i18n keys from @area/shared, translated when shown.
import type { ConfirmDto, LoginDto, RegisterDto } from '@area/shared';
import { z } from 'zod';

// Browsers put stray spaces around a pasted address; the API would refuse them.
const email = z
  .string()
  .trim()
  .min(1, 'auth.validation.emailRequired')
  // pipe: an empty value gets the "required" message only, not "invalid" as well.
  .pipe(z.email('auth.validation.emailInvalid'));

const tooLong = 'auth.validation.passwordTooLong';

export const loginSchema = z.object({
  email,
  password: z
    .string()
    .min(1, 'auth.validation.passwordRequired')
    .max(128, tooLong),
});

export const registerSchema = z.object({
  email,
  password: z
    .string()
    .min(1, 'auth.validation.passwordRequired')
    .pipe(
      z.string().min(12, 'auth.validation.passwordTooShort').max(128, tooLong),
    ),
});

// The token comes from the link, not from the form.
export const confirmSchema = z.object({
  password: z
    .string()
    .min(1, 'auth.validation.passwordRequired')
    .max(128, tooLong),
});

// Compile-time check: what a form submits must be accepted by the generated DTO.
type Extends<T extends U, U> = T;
export type LoginValues = Extends<z.infer<typeof loginSchema>, LoginDto>;
export type RegisterValues = Extends<
  z.infer<typeof registerSchema>,
  RegisterDto
>;
export type ConfirmValues = Extends<
  z.infer<typeof confirmSchema>,
  Pick<ConfirmDto, 'password'>
>;
