import { Module } from '@nestjs/common';
import { QueueModule } from './queue.module.js';
import { TestQueueProcessor } from './test-queue.processor.js';

/**
 * Consumer-side queue wiring. Import this module only from a worker process;
 * importing it from the API would start a BullMQ worker there as well.
 */
@Module({
  imports: [QueueModule],
  providers: [TestQueueProcessor],
})
export class QueueWorkerModule {}
