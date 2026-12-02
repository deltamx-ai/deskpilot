import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { IngestionService } from '../../ingestion/ingestion.service.js';
import type { IngestionJobData } from '../../ingestion/ingestion.types.js';
import { INGESTION_JOB_NAME, QUEUE_NAMES } from './queue.constants.js';

@Processor(QUEUE_NAMES.INGESTION)
export class IngestionProcessor extends WorkerHost {
  constructor(private readonly ingestionService: IngestionService) {
    super();
  }

  async process(job: Job<IngestionJobData>): Promise<void> {
    if (job.name !== INGESTION_JOB_NAME) {
      throw new Error(`Unsupported ingestion job: ${job.name}`);
    }

    await this.ingestionService.process(job.data);
  }
}
