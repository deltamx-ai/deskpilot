import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { QueueWorkerModule } from './../src/infrastructure/queue/queue-worker.module.js';
import { QueueService } from './../src/infrastructure/queue/queue.service.js';

describe('Queue (e2e)', () => {
  let app: INestApplication;
  let queueService: QueueService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule, QueueWorkerModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    queueService = app.get(QueueService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('enqueues a test job and waits for the worker to consume it', async () => {
    const jobId = await queueService.enqueueTestJob({
      message: 'queue-e2e',
    });
    const result = await queueService.waitForTestJob(jobId, 10_000);

    expect(result).toMatchObject({
      processed: true,
      message: 'queue-e2e',
    });
    expect(typeof result.processedAt).toBe('string');
  }, 15_000);
});
