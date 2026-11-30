import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../infrastructure/redis/redis.service.js';
import { withTimeout } from '../common/utils/with-timeout.js';
import { HealthDatabaseProbe } from './health-database.probe.js';

export interface ReadinessCheck {
  status: 'up' | 'down';
  durationMs: number;
}

export interface ReadinessReport {
  status: 'ok' | 'error';
  timestamp: string;
  uptimeSeconds: number;
  checks: Record<string, ReadinessCheck>;
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  private readonly timeoutMs: number;

  constructor(
    private readonly databaseProbe: HealthDatabaseProbe,
    private readonly redisService: RedisService,
    configService: ConfigService,
  ) {
    this.timeoutMs =
      configService.get<number>('HEALTH_CHECK_TIMEOUT_MS') ?? 3_000;
  }

  liveness(): {
    status: 'ok';
    timestamp: string;
    uptimeSeconds: number;
  } {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  async readiness(): Promise<ReadinessReport> {
    const [database, redis] = await Promise.all([
      this.check('database', () => this.databaseProbe.ping()),
      this.check('redis', () => this.redisService.ping()),
    ]);

    const checks = { database, redis };
    const healthy = Object.values(checks).every(
      (check) => check.status === 'up',
    );

    return {
      status: healthy ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      checks,
    };
  }

  private async check(
    name: string,
    probe: () => Promise<void>,
  ): Promise<ReadinessCheck> {
    const startedAt = Date.now();

    try {
      await withTimeout(
        probe(),
        this.timeoutMs,
        `${name} readiness check timed out`,
      );
      return { status: 'up', durationMs: Date.now() - startedAt };
    } catch (error) {
      // Keep the failure detail in server logs; do not expose connection
      // strings or credentials in the API response.
      this.logger.warn(
        `${name} readiness check failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return { status: 'down', durationMs: Date.now() - startedAt };
    }
  }
}
