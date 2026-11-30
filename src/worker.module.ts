import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { CommonModule } from './common/common.module.js';
import { DatabaseModule } from './database/database.module.js';
import { QueueModule } from './infrastructure/queue/queue.module.js';

/**
 * Worker-only module: no HTTP controllers. Run it in a separate process when
 * job volume grows; the shared QueueModule defines the Redis/worker wiring.
 */
@Module({
  imports: [AppConfigModule, CommonModule, DatabaseModule, QueueModule],
})
export class WorkerModule {}
