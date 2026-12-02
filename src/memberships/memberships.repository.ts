import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { workspaceMembers } from '../database/schema/workspaces.schema.js';
import { users } from '../database/schema/users.schema.js';
import {
  InsufficientWorkspaceRoleError,
  LastWorkspaceOwnerError,
} from './memberships.errors.js';
import type {
  MembershipView,
  UpdateMembershipInput,
} from './memberships.types.js';
import {
  toWorkspaceMemberStatusDb,
  toWorkspaceRoleDb,
} from '../workspaces/workspace-role.utils.js';

@Injectable()
export class MembershipsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async listForWorkspace(workspaceId: string): Promise<MembershipView[]> {
    return this.db
      .select({
        membership: workspaceMembers,
        user: {
          id: users.id,
          email: users.email,
          displayName: users.displayName,
        },
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(workspaceMembers.joinedAt, workspaceMembers.id);
  }

  async findById(
    workspaceId: string,
    membershipId: string,
  ): Promise<MembershipView | null> {
    const [view] = await this.db
      .select({
        membership: workspaceMembers,
        user: {
          id: users.id,
          email: users.email,
          displayName: users.displayName,
        },
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.id, membershipId),
        ),
      )
      .limit(1);

    return view ?? null;
  }

  async update(
    workspaceId: string,
    membershipId: string,
    actorUserId: string,
    input: UpdateMembershipInput,
  ): Promise<MembershipView> {
    const role = input.role ? toWorkspaceRoleDb(input.role) : undefined;
    const status = input.status
      ? toWorkspaceMemberStatusDb(input.status)
      : undefined;

    return this.db.transaction(async (tx) => {
      const [actor] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, actorUserId),
          ),
        )
        .for('update')
        .limit(1);

      if (
        !actor ||
        actor.status !== 'active' ||
        (actor.role !== 'owner' && actor.role !== 'admin')
      ) {
        throw new InsufficientWorkspaceRoleError();
      }

      const [target] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.id, membershipId),
          ),
        )
        .for('update')
        .limit(1);

      if (!target) {
        throw new Error('Membership not found');
      }

      if (target.role === 'owner' && actor.role !== 'owner') {
        throw new InsufficientWorkspaceRoleError();
      }

      const nextRole = role ?? target.role;
      const nextStatus = status ?? target.status;

      if (
        target.role === 'owner' &&
        target.status === 'active' &&
        (nextRole !== 'owner' || nextStatus !== 'active')
      ) {
        await this.assertNotLastOwner(tx, workspaceId);
      }

      await tx
        .update(workspaceMembers)
        .set({ role: nextRole, status: nextStatus })
        .where(eq(workspaceMembers.id, membershipId));

      const [updated] = await tx
        .select({
          membership: workspaceMembers,
          user: {
            id: users.id,
            email: users.email,
            displayName: users.displayName,
          },
        })
        .from(workspaceMembers)
        .innerJoin(users, eq(users.id, workspaceMembers.userId))
        .where(eq(workspaceMembers.id, membershipId))
        .limit(1);

      if (!updated) {
        throw new Error('Membership not found after update');
      }

      return updated;
    });
  }

  async remove(
    workspaceId: string,
    membershipId: string,
    actorUserId: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [actor] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, actorUserId),
          ),
        )
        .for('update')
        .limit(1);

      if (!actor || actor.status !== 'active') {
        throw new InsufficientWorkspaceRoleError();
      }

      const [target] = await tx
        .select()
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.id, membershipId),
          ),
        )
        .for('update')
        .limit(1);

      if (!target) {
        throw new Error('Membership not found');
      }

      const isSelfRemoval = target.userId === actorUserId;

      if (!isSelfRemoval && actor.role !== 'owner' && actor.role !== 'admin') {
        throw new InsufficientWorkspaceRoleError();
      }

      if (!isSelfRemoval && target.role === 'owner' && actor.role !== 'owner') {
        throw new InsufficientWorkspaceRoleError();
      }

      if (target.role === 'owner' && target.status === 'active') {
        await this.assertNotLastOwner(tx, workspaceId);
      }

      await tx
        .delete(workspaceMembers)
        .where(eq(workspaceMembers.id, membershipId));
    });
  }

  private async assertNotLastOwner(
    tx: Pick<Database, 'select'>,
    workspaceId: string,
  ): Promise<void> {
    const owners = await tx
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.role, 'owner'),
          eq(workspaceMembers.status, 'active'),
        ),
      )
      .for('update');

    if (owners.length <= 1) {
      throw new LastWorkspaceOwnerError();
    }
  }
}
