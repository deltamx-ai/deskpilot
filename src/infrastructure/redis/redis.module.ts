import { Global, Module } from '@nestjs/common';
import { REDIS_CLIENT } from './redis.constants.js';
import { redisProviders } from './redis.provider.js';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [...redisProviders, RedisService],
  exports: [REDIS_CLIENT, RedisService],
})
export class RedisModule {}
