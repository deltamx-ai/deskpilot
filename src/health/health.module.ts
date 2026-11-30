import { Module } from '@nestjs/common';
import { RedisModule } from '../infrastructure/redis/redis.module.js';
import { HealthController } from './health.controller.js';
import { HealthDatabaseProbe } from './health-database.probe.js';
import { HealthService } from './health.service.js';

@Module({
  imports: [RedisModule],
  controllers: [HealthController],
  providers: [HealthDatabaseProbe, HealthService],
})
export class HealthModule {}
