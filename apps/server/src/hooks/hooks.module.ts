import { Module } from '@nestjs/common';
import { HookTickService } from './hook-tick.service';

// Worker only: the api sends `hook.poll` through hook-poll.queue.ts, never ticks.
@Module({ providers: [HookTickService] })
export class HooksModule {}
