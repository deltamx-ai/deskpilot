import { Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { DRIZZLE, PG_POOL } from './database.constants.js';
import { schema } from './schema/index.js';

const logger = new Logger('DatabaseProvider');

export const databaseProviders: Provider[] = [
  {
    provide: PG_POOL,
    inject: [ConfigService],
    useFactory: (configService: ConfigService): Pool => {
      const pool = new Pool({
        connectionString: configService.getOrThrow<string>('DATABASE_URL'),
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
      });

      // Idle-client errors must be handled, otherwise Node can terminate the
      // process with an unhandled 'error' event.
      pool.on('error', (error: Error) => {
        logger.error('Unexpected PostgreSQL pool error', error.stack);
      });

      return pool;
    },
  },
  {
    provide: DRIZZLE,
    inject: [PG_POOL],
    useFactory: (pool: Pool) => drizzle(pool, { schema }),
  },
];
