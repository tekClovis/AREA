import { randomUUID } from "node:crypto";
import { Body, ConflictException, Controller, Post } from "@nestjs/common";
import { ApiBadRequestResponse, ApiConflictResponse } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";
import { ConflictErrorDto, RegisterDto, UserDto, ValidationErrorDto } from "./auth.schemas";

@Controller("auth")
export class AuthController {
  // In-memory store: persistence is out of scope for this spike.
  private readonly users = new Map<string, { id: string; email: string; password: string }>();

  @Post("register")
  @ZodResponse({ status: 201, type: UserDto })
  @ApiBadRequestResponse({ type: ValidationErrorDto.Output })
  @ApiConflictResponse({ type: ConflictErrorDto.Output })
  register(@Body() body: RegisterDto) {
    if (this.users.has(body.email)) {
      throw new ConflictException("Email already registered");
    }
    // The password is returned on purpose: the serializer must strip it.
    const user = { id: randomUUID(), email: body.email, password: body.password };
    this.users.set(body.email, user);
    return user;
  }
}
