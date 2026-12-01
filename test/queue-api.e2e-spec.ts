import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { TestQueueProcessor } from './../src/infrastructure/queue/test-queue.processor.js';
import { QueueService } from './../src/infrastructure/queue/queue.service.js';

describe('Queue API-only process (e2e)', () => {
  let app: INestApplication;
  let queueService: QueueService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    queueService = app.get(QueueService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('does not register the queue consumer in the API process', () => {
    expect(() => app.get(TestQueueProcessor, { strict: false })).toThrow();
  });

  it('leaves a job waiting when no worker process is registered', async () => {
    const jobId = await queueService.enqueueTestJob({
      message: 'api-only',
    });

    try {
      await new Promise((resolve) => setTimeout(resolve, 500));

      const job = await queueService.getTestJob(jobId);
      expect(job).not.toBeNull();

      const state = await job!.getState();
      expect(state).not.toBe('completed');
    } finally {
      const job = await queueService.getTestJob(jobId);
      await job?.remove();
    }
  });
});
