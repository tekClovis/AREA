import { Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { type AuthUser, CurrentUser } from '../../auth/current-user.decorator';
import { ApiProblem } from '../../openapi/problem.schemas';
import { TelegramLinkService } from './telegram-link.service';
import { TelegramLinkCodeDto } from './telegram.schemas';

@ApiTags('connections')
@Controller('connections/telegram')
export class TelegramController {
  constructor(private readonly telegramLink: TelegramLinkService) {}

  @Post('code')
  @HttpCode(201)
  @ZodResponse({ status: 201, type: TelegramLinkCodeDto })
  @ApiProblem('already-connected')
  createTelegramCode(
    @CurrentUser() user: AuthUser,
  ): Promise<TelegramLinkCodeDto> {
    return this.telegramLink.createCode(user.id);
  }
}
