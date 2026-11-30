import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUE_NAMES, TEST_JOB_NAME } from './queue.constants.js';
import type { TestJobData, TestJobResult } from './queue.types.js';

/**
 * Minimal worker proving the producer -> Redis -> worker path works.
 * Real workers will be split into their own modules/processes later.
 */
@Processor(QUEUE_NAMES.TEST)
export class TestQueueProcessor extends WorkerHost {
  private readonly logger = new Logger(TestQueueProcessor.name);

  async process(job: Job<TestJobData>): Promise<TestJobResult> {
    if (job.name !== TEST_JOB_NAME) {
      throw new Error(`Unsupported job name: ${job.name}`);
    }

    this.logger.log(`Consumed test job ${job.id}`);

    return {
      processed: true,
      message: job.data.message,
      processedAt: new Date().toISOString(),
    };
  }
}
