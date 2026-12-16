import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { type AuthUser, CurrentUser } from './current-user.decorator';
import { MeDto } from './me.schemas';
import { MeService } from './me.service';

// The signed-in account (docs/architecture/api.md §2), under the auth module's tag.
@ApiTags('Auth')
@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  @ZodResponse({ status: 200, type: MeDto })
  getMe(@CurrentUser() user: AuthUser): Promise<MeDto> {
    return this.me.get(user.id);
  }
}
