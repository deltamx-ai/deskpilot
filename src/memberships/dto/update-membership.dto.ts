import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import type {
  WorkspaceMemberStatusApi,
  WorkspaceRoleApi,
} from '../../workspaces/workspace-role.utils.js';

const roles: WorkspaceRoleApi[] = [
  'OWNER',
  'ADMIN',
  'KNOWLEDGE_MANAGER',
  'MEMBER',
];
const statuses: WorkspaceMemberStatusApi[] = ['ACTIVE', 'SUSPENDED'];

export class UpdateMembershipDto {
  @ApiPropertyOptional({ enum: roles })
  @IsOptional()
  @IsIn(roles)
  role?: WorkspaceRoleApi;

  @ApiPropertyOptional({ enum: statuses })
  @IsOptional()
  @IsIn(statuses)
  status?: WorkspaceMemberStatusApi;
}
