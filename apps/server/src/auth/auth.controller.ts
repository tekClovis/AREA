import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiFoundResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { ApiProblem, ProblemException } from '../openapi/problem.schemas';
import {
  ConfirmDto,
  GoogleExchangeDto,
  GoogleLoginQueryDto,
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
  readRefreshToken,
  resolveChannel,
  setRefreshCookie,
} from './channel';
import type { CookieResponse } from './cookies';
import { GoogleAuthService } from './google-auth.service';
import { pickLocale } from './locale';
import { type RedirectResponse, single, stateCookie } from './oauth-redirect';
import { Public } from './public.decorator';
import { type Session, SessionService } from './session.service';

const loginState = stateCookie('login_state', '/api/auth/google');

@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly google: GoogleAuthService,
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

  @Post('refresh')
  @ApiCookieAuth('refreshCookie')
  // Optional: the web app sends no body, its token is in the cookie.
  @ApiBody({ type: RefreshDto, required: false })
  @HttpCode(200)
  @ZodResponse({ status: 200, type: SessionResponseDto })
  @ApiProblem('validation', 'invalid-token', 'forbidden-origin')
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
  @ApiProblem('validation', 'forbidden-origin')
  async logout(
    @Body() body: RefreshDto,
    @Req() req: ChannelRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<void> {
    const channel = resolveChannel(req);
    await this.sessions.logout(readRefreshToken(req, channel, body));
    if (channel === 'web') clearRefreshCookie(req, res);
  }

  @Get('google')
  @ApiFoundResponse({
    description: 'Redirect to Google OIDC authorization endpoint',
    headers: { Location: { schema: { type: 'string' } } },
  })
  @ApiProblem('validation')
  async googleLogin(
    @Query() query: GoogleLoginQueryDto,
    @Req() req: ChannelRequest,
    @Res() res: RedirectResponse,
  ): Promise<void> {
    const { url, state } = await this.google.start(
      query.client,
      query.codeChallenge,
    );
    loginState.set(req, res, state);
    // No body: res.redirect would write one the contract does not declare.
    res.status(302).location(url).end();
  }

  @Get('google/callback')
  @ApiQuery({ name: 'state', required: false, type: String })
  @ApiQuery({ name: 'code', required: false, type: String })
  @ApiQuery({ name: 'error', required: false, type: String })
  @ApiFoundResponse({
    description:
      'Back to web or mobile (`area://callback`); `?error=<key>` on failure',
    headers: { Location: { schema: { type: 'string' } } },
  })
  async googleCallback(
    @Query() query: Record<string, unknown>,
    @Req() req: ChannelRequest,
    @Res() res: RedirectResponse,
  ): Promise<void> {
    const result = await this.google.callback(
      {
        state: single(query.state),
        code: single(query.code),
        error: single(query.error),
      },
      loginState.read(req),
    );
    loginState.clear(req, res);
    if (result.kind === 'web-session') {
      setRefreshCookie(req, res, result.session.refreshToken);
    }
    res.status(302).location(result.location).end();
  }

  @Post('google/exchange')
  @HttpCode(200)
  @ZodResponse({ status: 200, type: SessionResponseDto })
  @ApiProblem('validation', 'invalid-token', 'forbidden-origin')
  googleExchange(
    @Body() body: GoogleExchangeDto,
    @Req() req: ChannelRequest,
  ): Promise<SessionResponseDto> {
    if (resolveChannel(req) !== 'mobile') {
      throw new ProblemException('forbidden-origin');
    }
    return this.google.exchange(body.code, body.codeVerifier);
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
