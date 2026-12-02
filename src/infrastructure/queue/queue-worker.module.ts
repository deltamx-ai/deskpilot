import { Module } from '@nestjs/common';
import { QueueModule } from './queue.module.js';
import { TestQueueProcessor } from './test-queue.processor.js';
import { IngestionProcessor } from './ingestion.processor.js';
import { IngestionModule } from '../../ingestion/ingestion.module.js';

/**
 * Consumer-side queue wiring. Import this module only from a worker process;
 * importing it from the API would start a BullMQ worker there as well.
 */
@Module({
  imports: [QueueModule, IngestionModule],
  providers: [TestQueueProcessor, IngestionProcessor],
})
export class QueueWorkerModule {}
