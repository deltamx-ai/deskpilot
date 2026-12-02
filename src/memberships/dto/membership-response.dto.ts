import { ApiProperty } from '@nestjs/swagger';
import type { MembershipView } from '../memberships.types.js';
import {
  toWorkspaceMemberStatusApi,
  toWorkspaceRoleApi,
} from '../../workspaces/workspace-role.utils.js';

export class MembershipResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  workspaceId!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'alice@example.com' })
  email!: string;

  @ApiProperty({ example: 'Alice' })
  displayName!: string;

  @ApiProperty({
    enum: ['OWNER', 'ADMIN', 'KNOWLEDGE_MANAGER', 'MEMBER'],
  })
  role!: ReturnType<typeof toWorkspaceRoleApi>;

  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] })
  status!: ReturnType<typeof toWorkspaceMemberStatusApi>;

  @ApiProperty({ format: 'date-time' })
  joinedAt!: Date;

  static from(view: MembershipView): MembershipResponseDto {
    return Object.assign(new MembershipResponseDto(), {
      id: view.membership.id,
      workspaceId: view.membership.workspaceId,
      userId: view.user.id,
      email: view.user.email,
      displayName: view.user.displayName,
      role: toWorkspaceRoleApi(view.membership.role),
      status: toWorkspaceMemberStatusApi(view.membership.status),
      joinedAt: view.membership.joinedAt,
    });
  }
}
