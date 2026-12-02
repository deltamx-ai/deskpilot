import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import {
  organizationMembers,
  organizations,
} from '../database/schema/organizations.schema.js';
import type {
  Organization,
  OrganizationMember,
} from '../database/schema/organizations.schema.js';
import { OrganizationSlugAlreadyInUseError } from './organizations.errors.js';
import type {
  CreateOrganizationInput,
  OrganizationAccess,
  UpdateOrganizationInput,
} from './organizations.types.js';
import {
  normalizeOrganizationName,
  normalizeOrganizationSlug,
} from './organizations.utils.js';

function getPostgresErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }

  const record = error as {
    code?: string;
    cause?: { code?: string };
  };

  return record.code ?? record.cause?.code;
}

@Injectable()
export class OrganizationsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /**
   * Creates the tenant and its initial owner membership atomically.
   * A failure on either insert must leave no organization behind.
   */
  async createWithOwner(
    input: CreateOrganizationInput,
  ): Promise<OrganizationAccess> {
    const name = normalizeOrganizationName(input.name);
    const slug = normalizeOrganizationSlug(input.slug);

    try {
      return await this.db.transaction(async (tx) => {
        const [organization] = await tx
          .insert(organizations)
          .values({ name, slug, status: 'active' })
          .returning();

        if (!organization) {
          throw new Error('Organization insert returned no row');
        }

        const [membership] = await tx
          .insert(organizationMembers)
          .values({
            organizationId: organization.id,
            userId: input.ownerUserId,
            role: 'owner',
            status: 'active',
          })
          .returning();

        if (!membership) {
          throw new Error('Owner membership insert returned no row');
        }

        return { organization, membership };
      });
    } catch (error) {
      if (getPostgresErrorCode(error) === '23505') {
        throw new OrganizationSlugAlreadyInUseError();
      }

      throw error;
    }
  }

  async updateById(
    id: string,
    input: UpdateOrganizationInput,
  ): Promise<Organization | null> {
    const changes: UpdateOrganizationInput = {};

    if (input.name !== undefined) {
      changes.name = normalizeOrganizationName(input.name);
    }

    if (input.slug !== undefined) {
      changes.slug = normalizeOrganizationSlug(input.slug);
    }

    if (Object.keys(changes).length === 0) {
      return this.findById(id);
    }

    try {
      const [organization] = await this.db
        .update(organizations)
        .set(changes)
        .where(eq(organizations.id, id))
        .returning();

      return organization ?? null;
    } catch (error) {
      if (getPostgresErrorCode(error) === '23505') {
        throw new OrganizationSlugAlreadyInUseError();
      }

      throw error;
    }
  }

  async findById(id: string): Promise<Organization | null> {
    const [organization] = await this.db
      .select()
      .from(organizations)
      .where(eq(organizations.id, id))
      .limit(1);

    return organization ?? null;
  }

  async findMembership(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMember | null> {
    const [membership] = await this.db
      .select()
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          eq(organizationMembers.userId, userId),
        ),
      )
      .limit(1);

    return membership ?? null;
  }

  async findByIdForUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationAccess | null> {
    const [access] = await this.db
      .select({
        organization: organizations,
        membership: organizationMembers,
      })
      .from(organizationMembers)
      .innerJoin(
        organizations,
        eq(organizations.id, organizationMembers.organizationId),
      )
      .where(
        and(
          eq(organizationMembers.organizationId, organizationId),
          eq(organizationMembers.userId, userId),
          eq(organizationMembers.status, 'active'),
          eq(organizations.status, 'active'),
        ),
      )
      .limit(1);

    return access ?? null;
  }

  async listForUser(userId: string): Promise<OrganizationAccess[]> {
    return this.db
      .select({
        organization: organizations,
        membership: organizationMembers,
      })
      .from(organizationMembers)
      .innerJoin(
        organizations,
        eq(organizations.id, organizationMembers.organizationId),
      )
      .where(
        and(
          eq(organizationMembers.userId, userId),
          eq(organizationMembers.status, 'active'),
          eq(organizations.status, 'active'),
        ),
      )
      .orderBy(organizations.createdAt);
  }
}
