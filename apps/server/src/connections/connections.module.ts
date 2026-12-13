import { Module } from '@nestjs/common';
import { integrations } from '../integrations/integrations';
import { ConnectionsController } from './connections.controller';
import { ConnectionsService, PROVIDERS } from './connections.service';

@Module({
  controllers: [ConnectionsController],
  providers: [
    ConnectionsService,
    { provide: PROVIDERS, useValue: integrations },
  ],
})
export class ConnectionsModule {}
