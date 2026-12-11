import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { ApiHeader, ApiNoContentResponse } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { ApiProblem } from '../openapi/problem.schemas';
import {
  ConfirmDto,
  RegisterDto,
  RegisterResponseDto,
  ResendDto,
} from './auth.schemas';
import { AuthService } from './auth.service';
import { pickLocale } from './locale';
import { Public } from './public.decorator';

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ZodResponse({ status: 201, type: RegisterResponseDto })
  @ApiHeader({ name: 'accept-language', required: false })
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

  @Post('confirm')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiProblem('validation', 'invalid-token', 'invalid-credentials')
  confirm(@Body() body: ConfirmDto): Promise<void> {
    return this.auth.confirm(body.token, body.password);
  }

  @Post('confirm/resend')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiHeader({ name: 'accept-language', required: false })
  @ApiProblem('validation')
  resendConfirmation(
    @Body() body: ResendDto,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<void> {
    return this.auth.resend(body.email, pickLocale(acceptLanguage));
  }
}
