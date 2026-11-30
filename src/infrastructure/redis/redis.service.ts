import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants.js';

@Injectable()
export class RedisService implements OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

  async ping(): Promise<void> {
    if (this.client.status === 'wait' || this.client.status === 'end') {
      await this.client.connect();
    }

    const response = String(await this.client.ping());

    if (response !== 'PONG') {
      throw new Error(`Unexpected Redis PING response: ${response}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    try {
      if (this.client.status === 'ready' || this.client.status === 'connect') {
        await this.client.quit();
      } else {
        this.client.disconnect();
      }
    } catch (error) {
      this.logger.warn(
        `Failed to close Redis client: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      this.client.disconnect();
    }
  }
}
