import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { knowledgeBases } from '../database/schema/knowledge-bases.schema.js';
import type { KnowledgeBase } from '../database/schema/knowledge-bases.schema.js';
import type {
  CreateKnowledgeBaseInput,
  UpdateKnowledgeBaseInput,
} from './knowledge-bases.types.js';

@Injectable()
export class KnowledgeBasesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async create(input: CreateKnowledgeBaseInput): Promise<KnowledgeBase> {
    const [knowledgeBase] = await this.db
      .insert(knowledgeBases)
      .values({
        workspaceId: input.workspaceId,
        name: input.name.trim(),
        description: input.description?.trim() || null,
        createdBy: input.createdBy,
        status: 'active',
      })
      .returning();

    if (!knowledgeBase) {
      throw new Error('Knowledge base insert returned no row');
    }

    return knowledgeBase;
  }

  async listForWorkspace(
    workspaceId: string,
    status?: 'active' | 'archived',
  ): Promise<KnowledgeBase[]> {
    const conditions = [eq(knowledgeBases.workspaceId, workspaceId)];

    if (status) {
      conditions.push(eq(knowledgeBases.status, status));
    }

    return this.db
      .select()
      .from(knowledgeBases)
      .where(and(...conditions))
      .orderBy(knowledgeBases.createdAt);
  }

  async findByIdForWorkspace(
    workspaceId: string,
    knowledgeBaseId: string,
  ): Promise<KnowledgeBase | null> {
    const [knowledgeBase] = await this.db
      .select()
      .from(knowledgeBases)
      .where(
        and(
          eq(knowledgeBases.workspaceId, workspaceId),
          eq(knowledgeBases.id, knowledgeBaseId),
        ),
      )
      .limit(1);

    return knowledgeBase ?? null;
  }

  async update(
    workspaceId: string,
    knowledgeBaseId: string,
    input: UpdateKnowledgeBaseInput,
  ): Promise<KnowledgeBase | null> {
    const changes: UpdateKnowledgeBaseInput = {};

    if (input.name !== undefined) {
      changes.name = input.name.trim();
    }

    if (input.description !== undefined) {
      changes.description = input.description?.trim() || null;
    }

    if (Object.keys(changes).length === 0) {
      return this.findByIdForWorkspace(workspaceId, knowledgeBaseId);
    }

    const [knowledgeBase] = await this.db
      .update(knowledgeBases)
      .set(changes)
      .where(
        and(
          eq(knowledgeBases.workspaceId, workspaceId),
          eq(knowledgeBases.id, knowledgeBaseId),
        ),
      )
      .returning();

    return knowledgeBase ?? null;
  }

  async archive(
    workspaceId: string,
    knowledgeBaseId: string,
  ): Promise<KnowledgeBase | null> {
    const [knowledgeBase] = await this.db
      .update(knowledgeBases)
      .set({ status: 'archived' })
      .where(
        and(
          eq(knowledgeBases.workspaceId, workspaceId),
          eq(knowledgeBases.id, knowledgeBaseId),
          eq(knowledgeBases.status, 'active'),
        ),
      )
      .returning();

    return knowledgeBase ?? null;
  }
}
