import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { ApiProblem } from '../openapi/problem.schemas';
import { loginState } from './oauth-redirect';
import { StartGoogleLinkResponseDto } from './auth.schemas';
import type { CookieRequest, CookieResponse } from './cookies';
import { type AuthUser, CurrentUser } from './current-user.decorator';
import { GoogleAuthService } from './google-auth.service';
import { MeDto } from './me.schemas';
import { MeService } from './me.service';

// The signed-in account (docs/architecture/api.md §2), under the auth module's tag.
@ApiTags('Auth')
@Controller('me')
export class MeController {
  constructor(
    private readonly me: MeService,
    private readonly google: GoogleAuthService,
  ) {}

  @Get()
  @ZodResponse({ status: 200, type: MeDto })
  getMe(@CurrentUser() user: AuthUser): Promise<MeDto> {
    return this.me.get(user.id);
  }

  // Link Google to this user whatever its email (database.md §3, link rule). Here, not under
  // /auth, which is public; the flow ends at the Google login callback, so it sets that cookie.
  @Post('identities/google/start')
  @HttpCode(200)
  @ZodResponse({ status: 200, type: StartGoogleLinkResponseDto })
  async startGoogleLink(
    @CurrentUser() user: AuthUser,
    @Req() req: CookieRequest,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<StartGoogleLinkResponseDto> {
    const { url, state } = await this.google.startLink(user.id);
    loginState.set(req, res, state);
    return { url };
  }

  @Delete('identities/google')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiProblem('last-sign-in-method')
  unlinkGoogle(@CurrentUser() user: AuthUser): Promise<void> {
    return this.me.unlinkGoogle(user.id);
  }
}
