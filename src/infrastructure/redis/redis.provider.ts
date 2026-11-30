import { Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants.js';

const logger = new Logger('RedisProvider');

export const redisProviders: Provider[] = [
  {
    provide: REDIS_CLIENT,
    inject: [ConfigService],
    useFactory: (configService: ConfigService): Redis => {
      const password = configService.get<string>('REDIS_PASSWORD');

      const client = new Redis({
        host: configService.getOrThrow<string>('REDIS_HOST'),
        port: configService.getOrThrow<number>('REDIS_PORT'),
        ...(password ? { password } : {}),
        db: configService.get<number>('REDIS_DB') ?? 0,
        lazyConnect: true,
        connectTimeout: 2_000,
        maxRetriesPerRequest: 1,
        retryStrategy: (times: number) => Math.min(times * 200, 2_000),
      });

      client.on('error', (error: Error) => {
        // ioredis emits errors for connection losses; log without crashing.
        logger.warn(`Redis client error: ${error.message}`);
      });

      return client;
    },
  },
];
