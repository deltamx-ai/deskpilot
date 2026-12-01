import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { QUEUE_NAMES, TEST_JOB_NAME } from './queue.constants.js';
import type { TestJobData, TestJobResult } from './queue.types.js';

type TestQueue = Queue<TestJobData, TestJobResult, typeof TEST_JOB_NAME>;
type TestJob = Job<TestJobData, TestJobResult, typeof TEST_JOB_NAME>;

@Injectable()
export class QueueService {
  constructor(
    @InjectQueue(QUEUE_NAMES.TEST) private readonly testQueue: TestQueue,
  ) {}

  async enqueueTestJob(data: TestJobData): Promise<string> {
    const job = await this.testQueue.add(TEST_JOB_NAME, data, {
      attempts: 1,
      removeOnComplete: 100,
      removeOnFail: 100,
    });

    if (!job.id) {
      throw new Error('BullMQ did not assign an id to the test job');
    }

    return job.id;
  }

  async getTestJob(jobId: string): Promise<TestJob | null> {
    const job = await this.testQueue.getJob(jobId);
    return job ?? null;
  }

  async waitForTestJob(
    jobId: string,
    timeoutMs = 5_000,
  ): Promise<TestJobResult> {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const job = await this.getTestJob(jobId);

      if (!job) {
        throw new Error(`Test job ${jobId} was not found`);
      }

      const state = await job.getState();

      if (state === 'completed') {
        // The job may have been fetched just before the worker finished;
        // refetch it so returnvalue is populated instead of stale null.
        const completedJob = await this.getTestJob(jobId);

        if (!completedJob) {
          throw new Error(`Completed test job ${jobId} was not found`);
        }

        return completedJob.returnvalue as TestJobResult;
      }

      if (state === 'failed') {
        throw new Error(`Test job ${jobId} failed: ${job.failedReason}`);
      }

      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    throw new Error(`Timed out waiting for test job ${jobId}`);
  }
}
