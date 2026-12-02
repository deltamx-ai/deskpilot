import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationSlugAlreadyInUseError } from './organizations.errors.js';
import { OrganizationsRepository } from './organizations.repository.js';
import type { OrganizationAccess } from './organizations.types.js';
import type { CreateOrganizationDto } from './dto/create-organization.dto.js';
import type { UpdateOrganizationDto } from './dto/update-organization.dto.js';

@Injectable()
export class OrganizationsService {
  constructor(private readonly repository: OrganizationsRepository) {}

  async create(
    userId: string,
    dto: CreateOrganizationDto,
  ): Promise<OrganizationAccess> {
    try {
      return await this.repository.createWithOwner({
        name: dto.name,
        slug: dto.slug,
        ownerUserId: userId,
      });
    } catch (error) {
      if (error instanceof OrganizationSlugAlreadyInUseError) {
        throw new ConflictException('Organization slug is already in use');
      }

      throw error;
    }
  }

  list(userId: string): Promise<OrganizationAccess[]> {
    return this.repository.listForUser(userId);
  }

  async get(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationAccess> {
    const access = await this.repository.findByIdForUser(
      organizationId,
      userId,
    );

    if (!access) {
      throw new NotFoundException('Organization not found');
    }

    return access;
  }

  async update(
    organizationId: string,
    userId: string,
    dto: UpdateOrganizationDto,
  ): Promise<OrganizationAccess> {
    const access = await this.repository.findByIdForUser(
      organizationId,
      userId,
    );

    if (!access) {
      throw new NotFoundException('Organization not found');
    }

    if (
      access.membership.role !== 'owner' &&
      access.membership.role !== 'admin'
    ) {
      throw new ForbiddenException(
        'Only organization owners and admins can update this organization',
      );
    }

    try {
      const organization = await this.repository.updateById(
        organizationId,
        dto,
      );

      if (!organization) {
        throw new NotFoundException('Organization not found');
      }

      return {
        organization,
        membership: access.membership,
      };
    } catch (error) {
      if (error instanceof OrganizationSlugAlreadyInUseError) {
        throw new ConflictException('Organization slug is already in use');
      }

      throw error;
    }
  }
}
