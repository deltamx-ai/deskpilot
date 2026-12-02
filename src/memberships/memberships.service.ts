import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InsufficientWorkspaceRoleError,
  LastWorkspaceOwnerError,
} from './memberships.errors.js';
import { MembershipsRepository } from './memberships.repository.js';
import type {
  MembershipView,
  UpdateMembershipInput,
} from './memberships.types.js';
import type { UpdateMembershipDto } from './dto/update-membership.dto.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import { AuditService } from '../audit/audit.service.js';

@Injectable()
export class MembershipsService {
  constructor(
    private readonly repository: MembershipsRepository,
    private readonly workspacesService: WorkspacesService,
    private readonly audit: AuditService,
  ) {}

  async list(workspaceId: string, userId: string): Promise<MembershipView[]> {
    await this.workspacesService.get(workspaceId, userId);
    return this.repository.listForWorkspace(workspaceId);
  }

  async update(
    workspaceId: string,
    userId: string,
    membershipId: string,
    dto: UpdateMembershipDto,
  ): Promise<MembershipView> {
    const actor = await this.workspacesService.get(workspaceId, userId);
    const target = await this.repository.findById(workspaceId, membershipId);

    if (!target) {
      throw new NotFoundException('Membership not found');
    }

    this.assertCanManage(actor.membership.role, target.membership, dto);

    try {
      const updated = await this.repository.update(
        workspaceId,
        membershipId,
        userId,
        dto as UpdateMembershipInput,
      );
      await this.audit.record({
        workspaceId,
        actorUserId: userId,
        action: 'membership.updated',
        targetType: 'workspace_member',
        targetId: membershipId,
        metadata: {
          role: updated.membership.role,
          status: updated.membership.status,
        },
      });
      return updated;
    } catch (error) {
      if (error instanceof LastWorkspaceOwnerError) {
        throw new ConflictException('LAST_OWNER_REQUIRED');
      }

      if (error instanceof InsufficientWorkspaceRoleError) {
        throw new ForbiddenException('Insufficient workspace role');
      }

      throw error;
    }
  }

  async remove(
    workspaceId: string,
    userId: string,
    membershipId: string,
  ): Promise<void> {
    const actor = await this.workspacesService.get(workspaceId, userId);
    const target = await this.repository.findById(workspaceId, membershipId);

    if (!target) {
      throw new NotFoundException('Membership not found');
    }

    if (
      target.membership.role === 'owner' &&
      actor.membership.role !== 'owner'
    ) {
      throw new ForbiddenException('Only an owner can remove another owner');
    }

    try {
      await this.repository.remove(workspaceId, membershipId, userId);
      await this.audit.record({
        workspaceId,
        actorUserId: userId,
        action: 'membership.removed',
        targetType: 'workspace_member',
        targetId: membershipId,
      });
    } catch (error) {
      if (error instanceof LastWorkspaceOwnerError) {
        throw new ConflictException('LAST_OWNER_REQUIRED');
      }

      if (error instanceof InsufficientWorkspaceRoleError) {
        throw new ForbiddenException('Insufficient workspace role');
      }

      throw error;
    }
  }

  async leave(workspaceId: string, userId: string): Promise<void> {
    const actor = await this.workspacesService.get(workspaceId, userId);

    try {
      await this.repository.remove(workspaceId, actor.membership.id, userId);
    } catch (error) {
      if (error instanceof LastWorkspaceOwnerError) {
        throw new ConflictException('LAST_OWNER_REQUIRED');
      }

      if (error instanceof InsufficientWorkspaceRoleError) {
        throw new ForbiddenException('Insufficient workspace role');
      }

      throw error;
    }
  }

  private assertCanManage(
    actorRole: 'owner' | 'admin' | 'knowledge_manager' | 'member',
    target: { role: 'owner' | 'admin' | 'knowledge_manager' | 'member' },
    dto: UpdateMembershipDto,
  ): void {
    if (actorRole !== 'owner' && actorRole !== 'admin') {
      throw new ForbiddenException(
        'Only workspace owners and admins can manage members',
      );
    }

    if (target.role === 'owner' && actorRole !== 'owner') {
      throw new ForbiddenException('Only an owner can manage another owner');
    }

    if (dto.role === 'OWNER' && actorRole !== 'owner') {
      throw new ForbiddenException('Only an owner can grant owner role');
    }
  }
}
