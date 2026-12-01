import { users, userStatus } from './users.schema.js';

/**
 * Drizzle schema entry point. Every table module is registered here so both
 * DatabaseModule and drizzle-kit use the same schema.
 */
export const schema = { users };

export { users, userStatus };
export type { NewUser, User } from './users.schema.js';
