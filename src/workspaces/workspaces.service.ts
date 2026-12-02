import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { WorkspaceSlugAlreadyInUseError } from './workspaces.errors.js';
import { WorkspacesRepository } from './workspaces.repository.js';
import type { WorkspaceAccess } from './workspaces.types.js';
import type { CreateWorkspaceDto } from './dto/create-workspace.dto.js';
import type { UpdateWorkspaceDto } from './dto/update-workspace.dto.js';

@Injectable()
export class WorkspacesService {
  constructor(private readonly repository: WorkspacesRepository) {}

  async create(
    userId: string,
    dto: CreateWorkspaceDto,
  ): Promise<WorkspaceAccess> {
    try {
      return await this.repository.createWithOwner({
        name: dto.name,
        slug: dto.slug,
        ownerUserId: userId,
      });
    } catch (error) {
      if (error instanceof WorkspaceSlugAlreadyInUseError) {
        throw new ConflictException('Workspace slug is already in use');
      }

      throw error;
    }
  }

  list(userId: string): Promise<WorkspaceAccess[]> {
    return this.repository.listForUser(userId);
  }

  async get(workspaceId: string, userId: string): Promise<WorkspaceAccess> {
    const access = await this.repository.findByIdForUser(workspaceId, userId);

    if (!access) {
      throw new NotFoundException('Workspace not found');
    }

    return access;
  }

  async update(
    workspaceId: string,
    userId: string,
    dto: UpdateWorkspaceDto,
  ): Promise<WorkspaceAccess> {
    const access = await this.repository.findByIdForUser(workspaceId, userId);

    if (!access) {
      throw new NotFoundException('Workspace not found');
    }

    if (
      access.membership.role !== 'owner' &&
      access.membership.role !== 'admin'
    ) {
      throw new ForbiddenException(
        'Only workspace owners and admins can update this workspace',
      );
    }

    try {
      const workspace = await this.repository.updateById(workspaceId, dto);

      if (!workspace) {
        throw new NotFoundException('Workspace not found');
      }

      return {
        workspace,
        membership: access.membership,
      };
    } catch (error) {
      if (error instanceof WorkspaceSlugAlreadyInUseError) {
        throw new ConflictException('Workspace slug is already in use');
      }

      throw error;
    }
  }
}
