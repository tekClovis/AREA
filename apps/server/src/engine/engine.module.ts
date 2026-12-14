import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { PROVIDERS } from '../connections/connections.service';
import type { Provider } from '../integrations/provider';
import { NodeRegistry } from '../nodes/node-registry';
import { WorkflowRunService } from './workflow-run.service';

// Worker only: the api never runs a workflow.
@Module({
  // ConnectionTokens and PROVIDERS come from ConnectionsModule.
  imports: [ConnectionsModule],
  providers: [
    WorkflowRunService,
    {
      provide: NodeRegistry,
      useFactory: (providers: readonly Provider[]) =>
        new NodeRegistry(providers),
      inject: [PROVIDERS],
    },
  ],
})
export class EngineModule {}
