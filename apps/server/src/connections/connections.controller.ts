import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiFoundResponse,
  ApiNoContentResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { type AuthUser, CurrentUser } from '../auth/current-user.decorator';
import { Public } from '../auth/public.decorator';
import { ApiProblem } from '../openapi/problem.schemas';
import {
  clearConnectState,
  readConnectState,
  setConnectState,
  type StateRequest,
  type StateResponse,
} from './connect-state';
import {
  ConnectionDto,
  StartConnectionResponseDto,
} from './connections.schemas';
import { type CallbackQuery, ConnectionsService } from './connections.service';

type RedirectResponse = StateResponse & {
  status(code: number): RedirectResponse;
  location(url: string): RedirectResponse;
  end(): void;
};

// Keeps a query value only when it is a single string: a repeated key is an array.
function single(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// Service connections (docs/architecture/api.md §2, §3).
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  @ZodResponse({ status: 200, type: [ConnectionDto] })
  listConnections(@CurrentUser() user: AuthUser): Promise<ConnectionDto[]> {
    return this.connections.list(user.id);
  }

  @Post(':provider/start')
  @HttpCode(200)
  @ZodResponse({ status: 200, type: StartConnectionResponseDto })
  @ApiProblem('not-found')
  async startConnection(
    @CurrentUser() user: AuthUser,
    @Param('provider') provider: string,
    @Req() req: StateRequest,
    @Res({ passthrough: true }) res: StateResponse,
  ): Promise<StartConnectionResponseDto> {
    const { url, state } = await this.connections.start(user.id, provider);
    setConnectState(req, res, state);
    return { url };
  }

  // Public: the provider sends the browser here; `state` names the user, the cookie the browser.
  @Public()
  @Get(':provider/callback')
  @ApiQuery({ name: 'state', required: false, type: String })
  @ApiQuery({ name: 'code', required: false, type: String })
  @ApiQuery({ name: 'error', required: false, type: String })
  @ApiFoundResponse({
    description: 'Back to the web app; `?error=<key>` on failure',
    headers: { Location: { schema: { type: 'string' } } },
  })
  @ApiProblem('not-found')
  async connectionCallback(
    @Param('provider') provider: string,
    @Query() query: Record<string, unknown>,
    @Req() req: StateRequest,
    @Res() res: RedirectResponse,
  ): Promise<void> {
    const parsed: CallbackQuery = {
      state: single(query.state),
      code: single(query.code),
      error: single(query.error),
    };
    const location = await this.connections.callback(
      provider,
      parsed,
      readConnectState(req),
    );
    clearConnectState(req, res);
    // No body: res.redirect would write one the contract does not declare.
    res.status(302).location(location).end();
  }

  @Delete(':provider')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiProblem('not-found')
  disconnect(
    @CurrentUser() user: AuthUser,
    @Param('provider') provider: string,
  ): Promise<void> {
    return this.connections.disconnect(user.id, provider);
  }
}
