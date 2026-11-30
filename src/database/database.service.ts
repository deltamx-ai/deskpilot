import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { DRIZZLE, PG_POOL } from './database.constants.js';
import type { Database } from './database.types.js';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  private closed = false;

  constructor(
    @Inject(DRIZZLE) readonly db: Database,
    @Inject(PG_POOL) private readonly pool: Pool,
  ) {}

  /** Lightweight connectivity probe used by readiness checks and tests. */
  async ping(): Promise<void> {
    await this.db.execute(sql`SELECT 1`);
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.closed) {
      return;
    }

    this.closed = true;

    try {
      await this.pool.end();
    } catch (error) {
      this.logger.warn(
        `Failed to close PostgreSQL pool: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
