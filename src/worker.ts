import { NestFactory } from '@nestjs/core';
import { JsonLogger } from './common/logger/json.logger.js';
import { WorkerModule } from './worker.module.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
  });

  app.useLogger(app.get(JsonLogger));
  app.enableShutdownHooks();

  app.get(JsonLogger).log({ event: 'worker_started' }, 'WorkerBootstrap');
}

void bootstrap().catch((error: unknown) => {
  const message =
    error instanceof Error ? (error.stack ?? error.message) : String(error);

  process.stderr.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      event: 'worker_bootstrap_failed',
      message,
    })}\n`,
  );
  process.exitCode = 1;
});
