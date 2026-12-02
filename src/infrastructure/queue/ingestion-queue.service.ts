import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { INGESTION_JOB_NAME, QUEUE_NAMES } from './queue.constants.js';
import type { IngestionJobData } from '../../ingestion/ingestion.types.js';

@Injectable()
export class IngestionQueueService {
  constructor(
    @InjectQueue(QUEUE_NAMES.INGESTION)
    private readonly queue: Queue<IngestionJobData>,
  ) {}

  async enqueue(data: IngestionJobData): Promise<void> {
    await this.queue.add(INGESTION_JOB_NAME, data, {
      jobId: data.runId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 2_000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    });
  }
}
