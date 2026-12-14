import { Controller, Get, Head } from '@nestjs/common';
import { type AuthUser, CurrentUser } from '../src/auth/current-user.decorator';
import { Public } from '../src/auth/public.decorator';

// Test-only routes: the guard has no protected route of its own until #46.
@Controller('test/protected')
export class ProtectedController {
  @Get()
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }

  @Head()
  probe(): void {}
}

@Public()
@Controller('test/open')
export class OpenController {
  @Get()
  open(): { ok: true } {
    return { ok: true };
  }
}
