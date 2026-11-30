import { Global, Module } from '@nestjs/common';
import { DRIZZLE, PG_POOL } from './database.constants.js';
import { databaseProviders } from './database.provider.js';
import { DatabaseService } from './database.service.js';

@Global()
@Module({
  providers: [...databaseProviders, DatabaseService],
  exports: [PG_POOL, DRIZZLE, DatabaseService],
})
export class DatabaseModule {}
