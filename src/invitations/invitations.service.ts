import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createRefreshToken,
  hashRefreshToken,
} from '../auth/refresh-token.utils.js';
import { normalizeEmail } from '../users/email.utils.js';
import type { UserView } from '../users/users.types.js';
import { toWorkspaceRoleDb } from '../workspaces/workspace-role.utils.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import type { CreateInvitationDto } from './dto/create-invitation.dto.js';
import type { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import {
  InvitationAlreadyMemberError,
  InvitationAlreadyPendingError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotFoundError,
  InvitationNotPendingError,
} from './invitations.errors.js';
import { InvitationsRepository } from './invitations.repository.js';
import { AuditService } from '../audit/audit.service.js';
import type { AcceptedInvitation } from './invitations.types.js';
import type { WorkspaceInvitation } from '../database/schema/invitations.schema.js';

export interface CreatedInvitation {
  invitation: WorkspaceInvitation;
  inviteUrl: string;
}

@Injectable()
export class InvitationsService {
  private readonly pepper: string;
  private readonly inviteBase: string;

  constructor(
    private readonly repository: InvitationsRepository,
    private readonly workspacesService: WorkspacesService,
    private readonly audit: AuditService,
    configService: ConfigService,
  ) {
    this.pepper = configService.getOrThrow<string>('INVITATION_TOKEN_PEPPER');
    this.inviteBase = configService.getOrThrow<string>('INVITATION_URL_BASE');
  }

  async create(
    workspaceId: string,
    userId: string,
    dto: CreateInvitationDto,
  ): Promise<CreatedInvitation> {
    const actor = await this.workspacesService.get(workspaceId, userId);
    this.assertOwnerOrAdmin(actor.membership.role);

    const email = normalizeEmail(dto.targetEmail);

    if (await this.repository.isMemberByEmail(workspaceId, email)) {
      throw new ConflictException('InvitationAlreadyMember');
    }

    await this.repository.expireStalePending(workspaceId, email);

    if (await this.repository.findPendingByEmail(workspaceId, email)) {
      throw new ConflictException('InvitationAlreadyPending');
    }

    const role = toWorkspaceRoleDb(dto.role);

    if (role === 'owner') {
      throw new ConflictException('Invitations cannot grant owner role');
    }

    const token = createRefreshToken();
    const expiresInHours = dto.expiresInHours ?? 72;
    const invitation = await this.repository.create({
      workspaceId,
      email,
      role,
      invitedBy: userId,
      tokenHash: hashRefreshToken(token, this.pepper),
      expiresAt: new Date(Date.now() + expiresInHours * 3_600_000),
    });

    const inviteUrl = new URL(this.inviteBase);
    inviteUrl.searchParams.set('token', token);

    await this.audit.record({
      workspaceId,
      actorUserId: userId,
      action: 'invitation.created',
      targetType: 'workspace_invitation',
      targetId: invitation.id,
      metadata: { email, role: invitation.role },
    });

    return { invitation, inviteUrl: inviteUrl.toString() };
  }

  async list(
    workspaceId: string,
    userId: string,
  ): Promise<WorkspaceInvitation[]> {
    const actor = await this.workspacesService.get(workspaceId, userId);
    this.assertOwnerOrAdmin(actor.membership.role);
    return this.repository.listForWorkspace(workspaceId);
  }

  async accept(
    user: UserView,
    dto: AcceptInvitationDto,
  ): Promise<AcceptedInvitation> {
    try {
      const accepted = await this.repository.accept(
        hashRefreshToken(dto.token, this.pepper),
        user,
      );
      await this.audit.record({
        workspaceId: accepted.workspace.id,
        actorUserId: user.id,
        action: 'invitation.accepted',
        targetType: 'workspace_invitation',
        targetId: accepted.invitation.id,
      });
      return accepted;
    } catch (error) {
      this.mapInvitationError(error);
    }
  }

  async revoke(
    workspaceId: string,
    userId: string,
    invitationId: string,
  ): Promise<void> {
    const actor = await this.workspacesService.get(workspaceId, userId);
    this.assertOwnerOrAdmin(actor.membership.role);

    try {
      await this.repository.revoke(workspaceId, invitationId);
      await this.audit.record({
        workspaceId,
        actorUserId: userId,
        action: 'invitation.revoked',
        targetType: 'workspace_invitation',
        targetId: invitationId,
      });
    } catch (error) {
      this.mapInvitationError(error);
    }
  }

  private assertOwnerOrAdmin(
    role: 'owner' | 'admin' | 'knowledge_manager' | 'member',
  ): void {
    if (role !== 'owner' && role !== 'admin') {
      throw new ForbiddenException(
        'Only workspace owners and admins can manage invitations',
      );
    }
  }

  private mapInvitationError(error: unknown): never {
    if (error instanceof InvitationNotFoundError) {
      throw new NotFoundException('Invitation not found');
    }

    if (error instanceof InvitationExpiredError) {
      throw new ConflictException('INVITATION_EXPIRED');
    }

    if (error instanceof InvitationNotPendingError) {
      throw new ConflictException('INVITATION_NOT_PENDING');
    }

    if (error instanceof InvitationEmailMismatchError) {
      throw new ForbiddenException('INVITATION_EMAIL_MISMATCH');
    }

    if (error instanceof InvitationAlreadyMemberError) {
      throw new ConflictException('INVITATION_ALREADY_MEMBER');
    }

    if (error instanceof InvitationAlreadyPendingError) {
      throw new ConflictException('INVITATION_ALREADY_PENDING');
    }

    throw error;
  }
}
