import {
  organizationMemberRole,
  organizationMembers,
  organizationMemberStatus,
  organizations,
  organizationStatus,
} from './organizations.schema.js';
import { users, userStatus } from './users.schema.js';

/**
 * Drizzle schema entry point. Every table module is registered here so both
 * DatabaseModule and drizzle-kit use the same schema.
 */
export const schema = {
  users,
  organizations,
  organizationMembers,
};

export {
  users,
  userStatus,
  organizations,
  organizationStatus,
  organizationMembers,
  organizationMemberRole,
  organizationMemberStatus,
};

export type { NewUser, User } from './users.schema.js';
export type {
  NewOrganization,
  NewOrganizationMember,
  Organization,
  OrganizationMember,
} from './organizations.schema.js';
