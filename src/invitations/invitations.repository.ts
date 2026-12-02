import { Inject, Injectable } from '@nestjs/common';
import { and, eq, lte } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { workspaceInvitations } from '../database/schema/invitations.schema.js';
import type { WorkspaceInvitation } from '../database/schema/invitations.schema.js';
import { users } from '../database/schema/users.schema.js';
import {
  workspaceMembers,
  workspaces,
} from '../database/schema/workspaces.schema.js';
import type { UserView } from '../users/users.types.js';
import {
  InvitationAlreadyMemberError,
  InvitationAlreadyPendingError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotFoundError,
  InvitationNotPendingError,
} from './invitations.errors.js';
import type {
  AcceptedInvitation,
  CreateInvitationInput,
} from './invitations.types.js';

@Injectable()
export class InvitationsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async create(input: CreateInvitationInput): Promise<WorkspaceInvitation> {
    try {
      const [invitation] = await this.db
        .insert(workspaceInvitations)
        .values({
          workspaceId: input.workspaceId,
          email: input.email,
          role: input.role,
          tokenHash: input.tokenHash,
          invitedBy: input.invitedBy,
          expiresAt: input.expiresAt,
          status: 'pending',
        })
        .returning();

      if (!invitation) {
        throw new Error('Invitation insert returned no row');
      }

      return invitation;
    } catch (error) {
      const record = error as { code?: string; cause?: { code?: string } };
      if ((record.code ?? record.cause?.code) === '23505') {
        throw new InvitationAlreadyPendingError();
      }
      throw error;
    }
  }

  async listForWorkspace(workspaceId: string): Promise<WorkspaceInvitation[]> {
    return this.db
      .select()
      .from(workspaceInvitations)
      .where(eq(workspaceInvitations.workspaceId, workspaceId))
      .orderBy(workspaceInvitations.createdAt);
  }

  async findById(
    workspaceId: string,
    invitationId: string,
  ): Promise<WorkspaceInvitation | null> {
    const [invitation] = await this.db
      .select()
      .from(workspaceInvitations)
      .where(
        and(
          eq(workspaceInvitations.workspaceId, workspaceId),
          eq(workspaceInvitations.id, invitationId),
        ),
      )
      .limit(1);

    return invitation ?? null;
  }

  async expireStalePending(workspaceId: string, email: string): Promise<void> {
    await this.db
      .update(workspaceInvitations)
      .set({ status: 'expired' })
      .where(
        and(
          eq(workspaceInvitations.workspaceId, workspaceId),
          eq(workspaceInvitations.email, email),
          eq(workspaceInvitations.status, 'pending'),
          lte(workspaceInvitations.expiresAt, new Date()),
        ),
      );
  }

  async findPendingByEmail(
    workspaceId: string,
    email: string,
  ): Promise<WorkspaceInvitation | null> {
    const [invitation] = await this.db
      .select()
      .from(workspaceInvitations)
      .where(
        and(
          eq(workspaceInvitations.workspaceId, workspaceId),
          eq(workspaceInvitations.email, email),
          eq(workspaceInvitations.status, 'pending'),
        ),
      )
      .limit(1);

    return invitation ?? null;
  }

  async isMemberByEmail(workspaceId: string, email: string): Promise<boolean> {
    const [membership] = await this.db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(users.email, email),
        ),
      )
      .limit(1);

    return Boolean(membership);
  }

  async revoke(
    workspaceId: string,
    invitationId: string,
  ): Promise<WorkspaceInvitation> {
    const [invitation] = await this.db
      .update(workspaceInvitations)
      .set({ status: 'revoked' })
      .where(
        and(
          eq(workspaceInvitations.workspaceId, workspaceId),
          eq(workspaceInvitations.id, invitationId),
          eq(workspaceInvitations.status, 'pending'),
        ),
      )
      .returning();

    if (!invitation) {
      const existing = await this.findById(workspaceId, invitationId);

      if (!existing) {
        throw new InvitationNotFoundError();
      }

      throw new InvitationNotPendingError();
    }

    return invitation;
  }

  async accept(tokenHash: string, user: UserView): Promise<AcceptedInvitation> {
    const result = await this.db.transaction(async (tx) => {
      const [invitation] = await tx
        .select()
        .from(workspaceInvitations)
        .where(eq(workspaceInvitations.tokenHash, tokenHash))
        .for('update')
        .limit(1);

      if (!invitation) {
        throw new InvitationNotFoundError();
      }

      if (invitation.status !== 'pending') {
        throw new InvitationNotPendingError();
      }

      if (invitation.expiresAt.getTime() <= Date.now()) {
        await tx
          .update(workspaceInvitations)
          .set({ status: 'expired' })
          .where(eq(workspaceInvitations.id, invitation.id));
        return null;
      }

      if (invitation.email !== user.email) {
        throw new InvitationEmailMismatchError();
      }

      const [workspace] = await tx
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, invitation.workspaceId))
        .limit(1);

      if (!workspace || workspace.status !== 'active') {
        throw new InvitationNotPendingError();
      }

      const [existingMembership] = await tx
        .select({ id: workspaceMembers.id })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, invitation.workspaceId),
            eq(workspaceMembers.userId, user.id),
          ),
        )
        .limit(1);

      if (existingMembership) {
        throw new InvitationAlreadyMemberError();
      }

      const [membership] = await tx
        .insert(workspaceMembers)
        .values({
          workspaceId: invitation.workspaceId,
          userId: user.id,
          role: invitation.role,
          status: 'active',
        })
        .returning();

      if (!membership) {
        throw new Error('Membership insert returned no row');
      }

      const [accepted] = await tx
        .update(workspaceInvitations)
        .set({ status: 'accepted', acceptedAt: new Date() })
        .where(eq(workspaceInvitations.id, invitation.id))
        .returning();

      if (!accepted) {
        throw new Error('Invitation update returned no row');
      }

      return { invitation: accepted, workspace, membership, user };
    });

    if (!result) {
      throw new InvitationExpiredError();
    }

    return result;
  }
}
