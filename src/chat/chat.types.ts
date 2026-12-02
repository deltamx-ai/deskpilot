import type {
  Message,
  MessageSource,
} from '../database/schema/conversations.schema.js';
import type { RetrievedChunk } from '../retrieval/retrieval.types.js';

export interface CreateConversationInput {
  workspaceId: string;
  knowledgeBaseId: string;
  createdBy: string;
  title: string;
}

export interface CreateMessageInput {
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  answerStatus?:
    | 'answered'
    | 'insufficient_evidence'
    | 'needs_human_review'
    | 'failed'
    | null;
  providerModel?: string | null;
  idempotencyKey?: string | null;
}

export interface CreateSourceInput {
  chunk: RetrievedChunk;
  sourceOrder: number;
}

export interface AnswerBundle {
  userMessage: Message;
  assistantMessage: Message;
  sources: MessageSource[];
}
