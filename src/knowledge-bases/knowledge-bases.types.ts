import type { KnowledgeBase } from '../database/schema/knowledge-bases.schema.js';

export interface CreateKnowledgeBaseInput {
  workspaceId: string;
  name: string;
  description?: string | null;
  createdBy: string;
}

export interface UpdateKnowledgeBaseInput {
  name?: string;
  description?: string | null;
}

export type KnowledgeBaseRecord = KnowledgeBase;
