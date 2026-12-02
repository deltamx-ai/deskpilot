import { ApiProperty } from '@nestjs/swagger';
import type { OrganizationAccess } from '../organizations.types.js';

export class OrganizationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Acme Knowledge' })
  name!: string;

  @ApiProperty({ example: 'acme-knowledge' })
  slug!: string;

  @ApiProperty({ enum: ['active', 'suspended'], example: 'active' })
  status!: 'active' | 'suspended';

  @ApiProperty({
    enum: ['owner', 'admin', 'member'],
    example: 'owner',
    description: 'Current user role in this organization',
  })
  role!: 'owner' | 'admin' | 'member';

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  static from(access: OrganizationAccess): OrganizationResponseDto {
    return Object.assign(new OrganizationResponseDto(), {
      id: access.organization.id,
      name: access.organization.name,
      slug: access.organization.slug,
      status: access.organization.status,
      role: access.membership.role,
      createdAt: access.organization.createdAt,
      updatedAt: access.organization.updatedAt,
    });
  }
}
