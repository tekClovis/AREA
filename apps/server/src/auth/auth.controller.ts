import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ZodResponse } from 'nestjs-zod';
import { ApiProblem } from '../openapi/problem.schemas';
import { RegisterDto, RegisterResponseDto } from './auth.schemas';
import { AuthService } from './auth.service';
import { pickLocale } from './locale';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ZodResponse({ status: 201, type: RegisterResponseDto })
  @ApiProblem('validation', 'email-taken')
  register(
    @Body() body: RegisterDto,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<RegisterResponseDto> {
    return this.auth.register(
      body.email,
      body.password,
      pickLocale(acceptLanguage),
    );
  }
}
