import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import {
  workspaceMembers,
  workspaces,
} from '../database/schema/workspaces.schema.js';
import type {
  Workspace,
  WorkspaceMember,
} from '../database/schema/workspaces.schema.js';
import { WorkspaceSlugAlreadyInUseError } from './workspaces.errors.js';
import type {
  CreateWorkspaceInput,
  WorkspaceAccess,
  UpdateWorkspaceInput,
} from './workspaces.types.js';
import {
  normalizeWorkspaceName,
  normalizeWorkspaceSlug,
} from './workspaces.utils.js';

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
export class WorkspacesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /**
   * Creates the tenant and its initial owner membership atomically.
   * A failure on either insert must leave no workspace behind.
   */
  async createWithOwner(input: CreateWorkspaceInput): Promise<WorkspaceAccess> {
    const name = normalizeWorkspaceName(input.name);
    const slug = normalizeWorkspaceSlug(input.slug);

    try {
      return await this.db.transaction(async (tx) => {
        const [workspace] = await tx
          .insert(workspaces)
          .values({ name, slug, status: 'active' })
          .returning();

        if (!workspace) {
          throw new Error('Workspace insert returned no row');
        }

        const [membership] = await tx
          .insert(workspaceMembers)
          .values({
            workspaceId: workspace.id,
            userId: input.ownerUserId,
            role: 'owner',
            status: 'active',
          })
          .returning();

        if (!membership) {
          throw new Error('Owner membership insert returned no row');
        }

        return { workspace, membership };
      });
    } catch (error) {
      if (getPostgresErrorCode(error) === '23505') {
        throw new WorkspaceSlugAlreadyInUseError();
      }

      throw error;
    }
  }

  async updateById(
    id: string,
    input: UpdateWorkspaceInput,
  ): Promise<Workspace | null> {
    const changes: UpdateWorkspaceInput = {};

    if (input.name !== undefined) {
      changes.name = normalizeWorkspaceName(input.name);
    }

    if (input.slug !== undefined) {
      changes.slug = normalizeWorkspaceSlug(input.slug);
    }

    if (Object.keys(changes).length === 0) {
      return this.findById(id);
    }

    try {
      const [workspace] = await this.db
        .update(workspaces)
        .set(changes)
        .where(eq(workspaces.id, id))
        .returning();

      return workspace ?? null;
    } catch (error) {
      if (getPostgresErrorCode(error) === '23505') {
        throw new WorkspaceSlugAlreadyInUseError();
      }

      throw error;
    }
  }

  async findById(id: string): Promise<Workspace | null> {
    const [workspace] = await this.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, id))
      .limit(1);

    return workspace ?? null;
  }

  async findMembership(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceMember | null> {
    const [membership] = await this.db
      .select()
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId),
        ),
      )
      .limit(1);

    return membership ?? null;
  }

  async findByIdForUser(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceAccess | null> {
    const [access] = await this.db
      .select({
        workspace: workspaces,
        membership: workspaceMembers,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, userId),
          eq(workspaceMembers.status, 'active'),
          eq(workspaces.status, 'active'),
        ),
      )
      .limit(1);

    return access ?? null;
  }

  async listForUser(userId: string): Promise<WorkspaceAccess[]> {
    return this.db
      .select({
        workspace: workspaces,
        membership: workspaceMembers,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(
        and(
          eq(workspaceMembers.userId, userId),
          eq(workspaceMembers.status, 'active'),
          eq(workspaces.status, 'active'),
        ),
      )
      .orderBy(workspaces.createdAt);
  }
}
