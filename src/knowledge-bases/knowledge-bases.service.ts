import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { KnowledgeBase } from '../database/schema/knowledge-bases.schema.js';
import type { WorkspaceMember } from '../database/schema/workspaces.schema.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import type { CreateKnowledgeBaseDto } from './dto/create-knowledge-base.dto.js';
import type { UpdateKnowledgeBaseDto } from './dto/update-knowledge-base.dto.js';
import { KnowledgeBasesRepository } from './knowledge-bases.repository.js';

type Role = WorkspaceMember['role'];

@Injectable()
export class KnowledgeBasesService {
  constructor(
    private readonly repository: KnowledgeBasesRepository,
    private readonly workspacesService: WorkspacesService,
  ) {}

  async create(
    workspaceId: string,
    userId: string,
    dto: CreateKnowledgeBaseDto,
  ): Promise<KnowledgeBase> {
    await this.requireRole(workspaceId, userId, [
      'owner',
      'admin',
      'knowledge_manager',
    ]);

    return this.repository.create({
      workspaceId,
      name: dto.name,
      description: dto.description,
      createdBy: userId,
    });
  }

  async list(
    workspaceId: string,
    userId: string,
    status?: 'active' | 'archived',
  ): Promise<KnowledgeBase[]> {
    await this.workspacesService.get(workspaceId, userId);
    return this.repository.listForWorkspace(workspaceId, status);
  }

  async get(
    workspaceId: string,
    userId: string,
    knowledgeBaseId: string,
  ): Promise<KnowledgeBase> {
    await this.workspacesService.get(workspaceId, userId);
    const knowledgeBase = await this.repository.findByIdForWorkspace(
      workspaceId,
      knowledgeBaseId,
    );

    if (!knowledgeBase) {
      throw new NotFoundException('Knowledge base not found');
    }

    return knowledgeBase;
  }

  async update(
    workspaceId: string,
    userId: string,
    knowledgeBaseId: string,
    dto: UpdateKnowledgeBaseDto,
  ): Promise<KnowledgeBase> {
    await this.requireRole(workspaceId, userId, [
      'owner',
      'admin',
      'knowledge_manager',
    ]);

    const knowledgeBase = await this.repository.update(
      workspaceId,
      knowledgeBaseId,
      dto,
    );

    if (!knowledgeBase) {
      throw new NotFoundException('Knowledge base not found');
    }

    return knowledgeBase;
  }

  async archive(
    workspaceId: string,
    userId: string,
    knowledgeBaseId: string,
  ): Promise<KnowledgeBase> {
    await this.requireRole(workspaceId, userId, ['owner', 'admin']);

    const knowledgeBase = await this.repository.archive(
      workspaceId,
      knowledgeBaseId,
    );

    if (!knowledgeBase) {
      throw new NotFoundException('Knowledge base not found');
    }

    return knowledgeBase;
  }

  private async requireRole(
    workspaceId: string,
    userId: string,
    allowed: Role[],
  ): Promise<void> {
    const access = await this.workspacesService.get(workspaceId, userId);

    if (!allowed.includes(access.membership.role)) {
      throw new ForbiddenException('Insufficient workspace role');
    }
  }
}
