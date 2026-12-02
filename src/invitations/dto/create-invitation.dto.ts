import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import type { WorkspaceRoleApi } from '../../workspaces/workspace-role.utils.js';

const normalizeEmail = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const invitableRoles: WorkspaceRoleApi[] = [
  'ADMIN',
  'KNOWLEDGE_MANAGER',
  'MEMBER',
];

export class CreateInvitationDto {
  @ApiProperty({ example: 'bob@example.com' })
  @Transform(normalizeEmail)
  @IsEmail()
  targetEmail!: string;

  @ApiProperty({ enum: invitableRoles, example: 'MEMBER' })
  @IsIn(invitableRoles)
  role!: 'ADMIN' | 'KNOWLEDGE_MANAGER' | 'MEMBER';

  @ApiProperty({ example: 72, minimum: 1, maximum: 168 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  expiresInHours?: number;
}
