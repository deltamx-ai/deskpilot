import { ApiProperty } from '@nestjs/swagger';
import type { WorkspaceInvitation } from '../../database/schema/invitations.schema.js';
import type { AcceptedInvitation } from '../invitations.types.js';
import {
  toWorkspaceMemberStatusApi,
  toWorkspaceRoleApi,
} from '../../workspaces/workspace-role.utils.js';

const statusByDb = {
  pending: 'PENDING',
  accepted: 'ACCEPTED',
  revoked: 'REVOKED',
  expired: 'EXPIRED',
} as const;

export type InvitationStatusApi = (typeof statusByDb)[keyof typeof statusByDb];

export class InvitationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  workspaceId!: string;

  @ApiProperty({ example: 'bob@example.com' })
  targetEmail!: string;

  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'KNOWLEDGE_MANAGER', 'MEMBER'] })
  role!: ReturnType<typeof toWorkspaceRoleApi>;

  @ApiProperty({ enum: ['PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED'] })
  status!: InvitationStatusApi;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: Date;

  @ApiProperty({ format: 'date-time', nullable: true })
  acceptedAt!: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  static from(invitation: WorkspaceInvitation): InvitationResponseDto {
    return Object.assign(new InvitationResponseDto(), {
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      targetEmail: invitation.email,
      role: toWorkspaceRoleApi(invitation.role),
      status: statusByDb[invitation.status],
      expiresAt: invitation.expiresAt,
      acceptedAt: invitation.acceptedAt,
      createdAt: invitation.createdAt,
    });
  }
}

export class CreateInvitationResponseDto {
  @ApiProperty({ type: InvitationResponseDto })
  invitation!: InvitationResponseDto;

  @ApiProperty({
    example: 'http://localhost:3000/invite?token=...',
    description: 'Returned once at creation time; store/send securely',
  })
  inviteUrl!: string;
}

export class AcceptedInvitationResponseDto {
  @ApiProperty({ format: 'uuid' })
  workspaceId!: string;

  @ApiProperty()
  workspaceName!: string;

  @ApiProperty()
  workspaceSlug!: string;

  @ApiProperty({ format: 'uuid' })
  membershipId!: string;

  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'KNOWLEDGE_MANAGER', 'MEMBER'] })
  role!: ReturnType<typeof toWorkspaceRoleApi>;

  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] })
  status!: ReturnType<typeof toWorkspaceMemberStatusApi>;

  static from(result: AcceptedInvitation): AcceptedInvitationResponseDto {
    return Object.assign(new AcceptedInvitationResponseDto(), {
      workspaceId: result.workspace.id,
      workspaceName: result.workspace.name,
      workspaceSlug: result.workspace.slug,
      membershipId: result.membership.id,
      role: toWorkspaceRoleApi(result.membership.role),
      status: toWorkspaceMemberStatusApi(result.membership.status),
    });
  }
}
