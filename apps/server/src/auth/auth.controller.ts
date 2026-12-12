import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { ApiProblem, ProblemException } from '../openapi/problem.schemas';
import {
  ConfirmDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  RegisterResponseDto,
  ResendDto,
  SessionResponseDto,
} from './auth.schemas';
import { AuthService } from './auth.service';
import {
  type Channel,
  type ChannelRequest,
  clearRefreshCookie,
  type CookieResponse,
  readRefreshToken,
  resolveChannel,
  setRefreshCookie,
} from './channel';
import { pickLocale } from './locale';
import { Public } from './public.decorator';
import { type Session, SessionService } from './session.service';
import { ThrottlerGuard } from '@nestjs/throttler';

@Public()
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Post('register')
  @ZodResponse({ status: 201, type: RegisterResponseDto })
  @ApiHeader({ name: 'accept-language', required: false })
  @ApiProblem('validation', 'email-taken', 'rate-limited')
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
  @ApiProblem(
    'validation',
    'invalid-token',
    'invalid-credentials',
    'rate-limited',
  )
  confirm(@Body() body: ConfirmDto): Promise<void> {
    return this.auth.confirm(body.token, body.password);
  }

  @Post('confirm/resend')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiHeader({ name: 'accept-language', required: false })
  @ApiProblem('validation', 'rate-limited')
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
    'rate-limited',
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

  @Post('refresh')
  @ApiCookieAuth('refreshCookie')
  // Optional: the web app sends no body, its token is in the cookie.
  @ApiBody({ type: RefreshDto, required: false })
  @HttpCode(200)
  @ZodResponse({ status: 200, type: SessionResponseDto })
  @ApiProblem('validation', 'invalid-token', 'forbidden-origin', 'rate-limited')
  async refresh(
    @Body() body: RefreshDto,
    @Req() req: ChannelRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<SessionResponseDto> {
    const channel = resolveChannel(req);
    const token = readRefreshToken(req, channel, body);
    if (!token) throw new ProblemException('invalid-token');
    return this.send(req, res, channel, await this.sessions.refresh(token));
  }

  @Post('logout')
  @ApiCookieAuth('refreshCookie')
  // Optional: the web app sends no body, its token is in the cookie.
  @ApiBody({ type: RefreshDto, required: false })
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiProblem('validation', 'forbidden-origin', 'rate-limited')
  async logout(
    @Body() body: RefreshDto,
    @Req() req: ChannelRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<void> {
    const channel = resolveChannel(req);
    await this.sessions.logout(readRefreshToken(req, channel, body));
    if (channel === 'web') clearRefreshCookie(req, res);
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
