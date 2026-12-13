import { Module } from '@nestjs/common';
import { integrations } from '../integrations/integrations';
import { ConnectionTokens } from './connection-tokens.service';
import { ConnectionsController } from './connections.controller';
import { ConnectionsService, PROVIDERS } from './connections.service';

@Module({
  controllers: [ConnectionsController],
  providers: [
    ConnectionsService,
    ConnectionTokens,
    { provide: PROVIDERS, useValue: integrations },
  ],
  // The hooks and the nodes (#53+) get their tokens from here; workflows its providers.
  exports: [ConnectionTokens, PROVIDERS],
})
export class ConnectionsModule {}
