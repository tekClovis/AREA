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

export class LoginDto extends createZodDto(
  z.object({
    email: z.email(),
    password: z.string().min(1).max(128),
  }),
) {}

// The mobile app sends its refresh token here; the web app sends it as a cookie and no body.
export class RefreshDto extends createZodDto(
  z.object({ refreshToken: z.string().min(1).max(128).optional() }).default({}),
) {}

// refreshToken only for the mobile app: the web app gets it as an httpOnly cookie.
export class SessionResponseDto extends createZodDto(
  z.object({ accessToken: z.string(), refreshToken: z.string().optional() }),
) {}

export class GoogleLoginQueryDto extends createZodDto(
  z
    .object({
      client: z.enum(['web', 'mobile']),
      codeChallenge: z.string().min(43).max(128).optional(),
    })
    .refine((val) => val.client !== 'mobile' || !!val.codeChallenge, {
      path: ['codeChallenge'],
      message: 'codeChallenge is required for mobile login',
    })
    .refine((val) => val.client !== 'web' || val.codeChallenge === undefined, {
      path: ['codeChallenge'],
      message: 'codeChallenge is only allowed for mobile login',
    }),
) {}

export class GoogleExchangeDto extends createZodDto(
  z.object({
    code: z.string().min(1).max(128),
    codeVerifier: z.string().min(43).max(128),
  }),
) {}

export class StartGoogleLinkResponseDto extends createZodDto(
  z.object({ url: z.url() }),
) {}
