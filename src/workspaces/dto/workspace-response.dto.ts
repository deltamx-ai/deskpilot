import { ApiProperty } from '@nestjs/swagger';
import type { WorkspaceMember } from '../../database/schema/workspaces.schema.js';
import type { WorkspaceAccess } from '../workspaces.types.js';

const roleByDbValue = {
  owner: 'OWNER',
  admin: 'ADMIN',
  knowledge_manager: 'KNOWLEDGE_MANAGER',
  member: 'MEMBER',
} as const;

const statusByDbValue = {
  active: 'ACTIVE',
  archived: 'ARCHIVED',
  suspended: 'SUSPENDED',
} as const;

export type WorkspaceRoleResponse =
  (typeof roleByDbValue)[WorkspaceMember['role']];
export type WorkspaceStatusResponse =
  (typeof statusByDbValue)[keyof typeof statusByDbValue];

export class WorkspaceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Acme Knowledge' })
  name!: string;

  @ApiProperty({ example: 'acme-knowledge' })
  slug!: string;

  @ApiProperty({ enum: ['ACTIVE', 'ARCHIVED', 'SUSPENDED'], example: 'ACTIVE' })
  status!: WorkspaceStatusResponse;

  @ApiProperty({
    enum: ['OWNER', 'ADMIN', 'KNOWLEDGE_MANAGER', 'MEMBER'],
    example: 'OWNER',
    description: 'Current user role in this workspace',
  })
  role!: WorkspaceRoleResponse;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  static from(access: WorkspaceAccess): WorkspaceResponseDto {
    return Object.assign(new WorkspaceResponseDto(), {
      id: access.workspace.id,
      name: access.workspace.name,
      slug: access.workspace.slug,
      status: statusByDbValue[access.workspace.status],
      role: roleByDbValue[access.membership.role],
      createdAt: access.workspace.createdAt,
      updatedAt: access.workspace.updatedAt,
    });
  }
}
