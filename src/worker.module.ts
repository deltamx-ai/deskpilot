import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { CommonModule } from './common/common.module.js';
import { DatabaseModule } from './database/database.module.js';
import { QueueWorkerModule } from './infrastructure/queue/queue-worker.module.js';

/**
 * Worker-only module: no HTTP controllers. Run it in a separate process when
 * job volume grows; QueueWorkerModule adds the consumer wiring on top of QueueModule.
 */
@Module({
  imports: [AppConfigModule, CommonModule, DatabaseModule, QueueWorkerModule],
})
export class WorkerModule {}
