import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const RegisterSchema = z
  .object({
    email: z.email(),
    password: z.string().min(12),
  })
  .meta({ id: "Register" });

export const UserSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
  })
  .meta({ id: "User" });

// Body nestjs-zod's ZodValidationException produces (statusCode, message, Zod issues).
export const ValidationErrorSchema = z
  .object({
    statusCode: z.literal(400),
    message: z.string(),
    errors: z.array(
      z.looseObject({
        code: z.string(),
        message: z.string(),
        path: z.array(z.union([z.string(), z.number()])),
      }),
    ),
  })
  .meta({ id: "ValidationError" });

// Body Nest's built-in ConflictException produces.
export const ConflictErrorSchema = z
  .object({
    statusCode: z.literal(409),
    message: z.string(),
    error: z.literal("Conflict"),
  })
  .meta({ id: "ConflictError" });

export class RegisterDto extends createZodDto(RegisterSchema) {}
export class UserDto extends createZodDto(UserSchema) {}
export class ValidationErrorDto extends createZodDto(ValidationErrorSchema) {}
export class ConflictErrorDto extends createZodDto(ConflictErrorSchema) {}
