import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { PROVIDERS } from '../connections/connections.service';
import type { Provider } from '../integrations/provider';
import { NodeRegistry } from '../nodes/node-registry';
import { HookPollService } from './hook-poll.service';
import { HookTickService } from './hook-tick.service';

// Worker only: the api sends `hook.poll` through hook-poll.queue.ts, never ticks or polls.
@Module({
  // ConnectionTokens and PROVIDERS come from ConnectionsModule.
  imports: [ConnectionsModule],
  providers: [
    HookTickService,
    HookPollService,
    {
      provide: NodeRegistry,
      useFactory: (providers: readonly Provider[]) =>
        new NodeRegistry(providers),
      inject: [PROVIDERS],
    },
  ],
})
export class HooksModule {}
