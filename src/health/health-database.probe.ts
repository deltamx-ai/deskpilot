import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';

/**
 * Dedicated, short-timeout PostgreSQL probe for readiness checks.
 *
 * It intentionally does not use the application Drizzle pool: business queries
 * may need long timeouts, while a readiness probe must fail within a bounded
 * budget. The native pg timeouts also stop the query/connection instead of
 * leaving a raced promise running in the background.
 */
@Injectable()
export class HealthDatabaseProbe implements OnApplicationShutdown {
  private readonly logger = new Logger(HealthDatabaseProbe.name);
  private readonly pool: Pool;

  constructor(configService: ConfigService) {
    const timeoutMs =
      configService.get<number>('HEALTH_DB_TIMEOUT_MS') ?? 1_500;

    this.pool = new Pool({
      connectionString: configService.getOrThrow<string>('DATABASE_URL'),
      max: 1,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: timeoutMs,
      query_timeout: timeoutMs,
      statement_timeout: timeoutMs,
    });

    this.pool.on('error', (error: Error) => {
      this.logger.warn(`Health PostgreSQL pool error: ${error.message}`);
    });
  }

  async ping(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async onApplicationShutdown(): Promise<void> {
    try {
      await this.pool.end();
    } catch (error) {
      this.logger.warn(
        `Failed to close health PostgreSQL pool: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
