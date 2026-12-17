import { Module } from '@nestjs/common';
import { ConnectionsModule } from '../connections/connections.module';
import { PROVIDERS } from '../connections/connections.service';
import type { Provider } from '../integrations/provider';
import { NodeRegistry } from '../nodes/node-registry';
import { RunsService } from './runs.service';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';

@Module({
  // PROVIDERS comes from ConnectionsModule.
  imports: [ConnectionsModule],
  controllers: [WorkflowsController],
  providers: [
    WorkflowsService,
    RunsService,
    {
      provide: NodeRegistry,
      useFactory: (providers: readonly Provider[]) =>
        new NodeRegistry(providers),
      inject: [PROVIDERS],
    },
  ],
})
export class WorkflowsModule {}
