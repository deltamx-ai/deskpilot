import type {
  Organization,
  OrganizationMember,
} from '../database/schema/organizations.schema.js';

export interface CreateOrganizationInput {
  name: string;
  slug: string;
  ownerUserId: string;
}

export interface UpdateOrganizationInput {
  name?: string;
  slug?: string;
}

export interface OrganizationAccess {
  organization: Organization;
  membership: OrganizationMember;
}
