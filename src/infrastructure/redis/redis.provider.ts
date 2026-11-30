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
      const timeoutMs =
        configService.get<number>('HEALTH_REDIS_TIMEOUT_MS') ?? 1_000;

      const client = new Redis({
        host: configService.getOrThrow<string>('REDIS_HOST'),
        port: configService.getOrThrow<number>('REDIS_PORT'),
        ...(password ? { password } : {}),
        db: configService.get<number>('REDIS_DB') ?? 0,
        lazyConnect: true,
        connectTimeout: timeoutMs,
        commandTimeout: timeoutMs,
        maxRetriesPerRequest: 1,
        retryStrategy: (times: number) => (times > 1 ? null : 100),
      });

      client.on('error', (error: Error) => {
        // ioredis emits errors for connection losses; log without crashing.
        logger.warn(`Redis client error: ${error.message}`);
      });

      return client;
    },
  },
];
