import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { integrations } from '../integrations/integrations';
import { NodeRegistry } from '../nodes/node-registry';
import { HookPollService } from './hook-poll.service';
import { HookTickService } from './hook-tick.service';

// Worker only: the api sends `hook.poll` through hook-poll.queue.ts, never ticks.
@Module({
  imports: [ConnectionsModule],
  providers: [
    HookTickService,
    HookPollService,
    { provide: NodeRegistry, useFactory: () => new NodeRegistry(integrations) },
  ],
})
export class HooksModule {}
