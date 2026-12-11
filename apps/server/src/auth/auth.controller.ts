import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiHeader, ApiNoContentResponse } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { ApiProblem } from '../openapi/problem.schemas';
import {
  ConfirmDto,
  LoginDto,
  RegisterDto,
  RegisterResponseDto,
  ResendDto,
  SessionResponseDto,
} from './auth.schemas';
import { AuthService } from './auth.service';
import {
  type Channel,
  type ChannelRequest,
  type CookieResponse,
  resolveChannel,
  setRefreshCookie,
} from './channel';
import { pickLocale } from './locale';
import { Public } from './public.decorator';
import { type Session, SessionService } from './session.service';

@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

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

  @Post('login')
  @HttpCode(200)
  @ZodResponse({ status: 200, type: SessionResponseDto })
  @ApiProblem(
    'validation',
    'invalid-credentials',
    'email-not-confirmed',
    'forbidden-origin',
  )
  async login(
    @Body() body: LoginDto,
    @Req() req: ChannelRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<SessionResponseDto> {
    // Before any lookup: a foreign page learns nothing about the credentials.
    const channel = resolveChannel(req);
    const session = await this.sessions.login(body.email, body.password);
    return this.send(req, res, channel, session);
  }

  // The refresh token leaves only through the channel's own carrier (api.md §3).
  private send(
    req: ChannelRequest,
    res: CookieResponse,
    channel: Channel,
    session: Session,
  ): SessionResponseDto {
    if (channel === 'mobile') return session;
    setRefreshCookie(req, res, session.refreshToken);
    return { accessToken: session.accessToken };
  }
}
