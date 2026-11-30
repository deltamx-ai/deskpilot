import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { schema } from './schema/index.js';

export type Database = NodePgDatabase<typeof schema>;
