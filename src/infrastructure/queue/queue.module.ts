import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QUEUE_NAMES } from './queue.constants.js';
import { QueueService } from './queue.service.js';
import { IngestionQueueService } from './ingestion-queue.service.js';

/**
 * Producer-side queue wiring. Consumers live in QueueWorkerModule and are
 * only registered by the worker process.
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const password = configService.get<string>('REDIS_PASSWORD');

        return {
          connection: {
            host: configService.getOrThrow<string>('REDIS_HOST'),
            port: configService.getOrThrow<number>('REDIS_PORT'),
            ...(password ? { password } : {}),
            db: configService.get<number>('REDIS_DB') ?? 0,
            maxRetriesPerRequest: null,
          },
        };
      },
    }),
    BullModule.registerQueue({ name: QUEUE_NAMES.TEST }),
    BullModule.registerQueue({ name: QUEUE_NAMES.INGESTION }),
  ],
  providers: [QueueService, IngestionQueueService],
  exports: [QueueService, IngestionQueueService, BullModule],
})
export class QueueModule {}
