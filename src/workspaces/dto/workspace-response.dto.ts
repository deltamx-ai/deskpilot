import { ApiProperty } from '@nestjs/swagger';
import type { WorkspaceAccess } from '../workspaces.types.js';
import {
  toWorkspaceRoleApi,
  toWorkspaceStatusApi,
} from '../workspace-role.utils.js';

export class WorkspaceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Acme Knowledge' })
  name!: string;

  @ApiProperty({ example: 'acme-knowledge' })
  slug!: string;

  @ApiProperty({ enum: ['ACTIVE', 'ARCHIVED', 'SUSPENDED'], example: 'ACTIVE' })
  status!: ReturnType<typeof toWorkspaceStatusApi>;

  @ApiProperty({
    enum: ['OWNER', 'ADMIN', 'KNOWLEDGE_MANAGER', 'MEMBER'],
    example: 'OWNER',
    description: 'Current user role in this workspace',
  })
  role!: ReturnType<typeof toWorkspaceRoleApi>;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  static from(access: WorkspaceAccess): WorkspaceResponseDto {
    return Object.assign(new WorkspaceResponseDto(), {
      id: access.workspace.id,
      name: access.workspace.name,
      slug: access.workspace.slug,
      status: toWorkspaceStatusApi(access.workspace.status),
      role: toWorkspaceRoleApi(access.membership.role),
      createdAt: access.workspace.createdAt,
      updatedAt: access.workspace.updatedAt,
    });
  }
}
