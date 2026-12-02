import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { KnowledgeBasesService } from '../knowledge-bases/knowledge-bases.service.js';
import {
  LLM_PROVIDER,
  type LlmProvider,
} from '../infrastructure/ai/llm.types.js';
import { RetrievalService } from '../retrieval/retrieval.service.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import { UsageService } from '../usage/usage.service.js';
import type {
  Conversation,
  Message,
  MessageSource,
} from '../database/schema/conversations.schema.js';
import { ChatRepository } from './chat.repository.js';
import type { CreateConversationDto } from './dto/create-conversation.dto.js';
import type { CreateMessageDto } from './dto/create-message.dto.js';

export interface AskResult {
  userMessage: Message;
  assistantMessage: Message;
  sources: MessageSource[];
  usage: { model: string; inputTokens: number; outputTokens: number };
}

const SYSTEM_INSTRUCTIONS =
  'Answer only from the provided workspace sources. Cite source IDs exactly as given. ' +
  'If the sources are insufficient or conflicting, say so and do not invent details.';

@Injectable()
export class ChatService {
  constructor(
    private readonly repository: ChatRepository,
    private readonly workspacesService: WorkspacesService,
    private readonly knowledgeBasesService: KnowledgeBasesService,
    private readonly retrieval: RetrievalService,
    private readonly usageService: UsageService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
  ) {}

  async createConversation(
    workspaceId: string,
    userId: string,
    dto: CreateConversationDto,
  ): Promise<Conversation> {
    await this.workspacesService.get(workspaceId, userId);
    const knowledgeBase = await this.knowledgeBasesService.get(
      workspaceId,
      userId,
      dto.knowledgeBaseId,
    );

    if (knowledgeBase.status !== 'active') {
      throw new ConflictException('Knowledge base is archived');
    }

    return this.repository.createConversation({
      workspaceId,
      knowledgeBaseId: dto.knowledgeBaseId,
      createdBy: userId,
      title: dto.title,
    });
  }

  async listConversations(
    workspaceId: string,
    userId: string,
  ): Promise<Conversation[]> {
    await this.workspacesService.get(workspaceId, userId);
    return this.repository.listConversations(workspaceId, userId);
  }

  async getConversation(
    workspaceId: string,
    conversationId: string,
    userId: string,
  ): Promise<Conversation> {
    await this.workspacesService.get(workspaceId, userId);
    const conversation = await this.repository.findConversation(
      workspaceId,
      conversationId,
      userId,
    );

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  async listMessages(
    workspaceId: string,
    conversationId: string,
    userId: string,
  ): Promise<Message[]> {
    await this.getConversation(workspaceId, conversationId, userId);
    return this.repository.listMessages(conversationId);
  }

  async ask(
    workspaceId: string,
    conversationId: string,
    userId: string,
    dto: CreateMessageDto,
    idempotencyKey?: string,
  ): Promise<AskResult> {
    const conversation = await this.getConversation(
      workspaceId,
      conversationId,
      userId,
    );

    if (idempotencyKey) {
      const existing = await this.repository.findUserMessageByKey(
        conversationId,
        idempotencyKey,
      );

      if (existing) {
        return this.replayAnswer(existing);
      }
    }

    let userMessage: Message;

    try {
      userMessage = await this.repository.createMessage({
        conversationId,
        role: 'user',
        content: dto.content,
        idempotencyKey: idempotencyKey ?? null,
      });
    } catch (error) {
      if (this.isUniqueViolation(error) && idempotencyKey) {
        const existing = await this.repository.findUserMessageByKey(
          conversationId,
          idempotencyKey,
        );

        if (existing) {
          return this.replayAnswer(existing);
        }
      }

      throw error;
    }

    const retrieved = await this.retrieval.retrieve({
      workspaceId,
      knowledgeBaseId: conversation.knowledgeBaseId,
      query: dto.content,
    });

    if (retrieved.length === 0) {
      return this.saveAnswer(
        userMessage,
        'I do not have enough evidence to answer this question.',
        'insufficient_evidence',
        null,
        [],
        { inputTokens: 0, outputTokens: 0 },
      );
    }

    const startedAt = Date.now();
    let generated;

    try {
      generated = await this.llm.generate({
        systemInstructions: SYSTEM_INSTRUCTIONS,
        question: dto.content,
        context: retrieved.map((chunk) => ({
          sourceId: chunk.chunkId,
          content: chunk.content,
        })),
      });
    } catch {
      const failed = await this.repository.createAnswer(
        {
          conversationId,
          role: 'assistant',
          content: 'The answer could not be generated. Please retry later.',
          answerStatus: 'failed',
        },
        [],
      );
      await this.usageService.recordGeneration({
        workspaceId,
        userId,
        messageId: failed.message.id,
        provider: 'configured',
        model: 'unknown',
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - startedAt,
        success: false,
        errorCode: 'AI_GENERATION_FAILED',
      });
      throw new BadGatewayException('AI_GENERATION_FAILED');
    }

    const byId = new Map(retrieved.map((chunk) => [chunk.chunkId, chunk]));
    const cited = generated.citedSourceIds
      .map((id) => byId.get(id))
      .filter((chunk): chunk is NonNullable<typeof chunk> => Boolean(chunk));

    let answerStatus = generated.answerStatus;

    if (answerStatus === 'ANSWERED' && cited.length === 0) {
      answerStatus = 'NEEDS_HUMAN_REVIEW';
    }

    if (answerStatus === 'INSUFFICIENT_EVIDENCE') {
      cited.length = 0;
    }

    const dbStatus = {
      ANSWERED: 'answered',
      INSUFFICIENT_EVIDENCE: 'insufficient_evidence',
      NEEDS_HUMAN_REVIEW: 'needs_human_review',
    }[answerStatus] as
      'answered' | 'insufficient_evidence' | 'needs_human_review';

    const result = await this.saveAnswer(
      userMessage,
      generated.text,
      dbStatus,
      generated.model,
      cited,
      generated.usage,
    );

    await this.usageService.recordGeneration({
      workspaceId,
      userId,
      messageId: result.assistantMessage.id,
      provider: generated.model.startsWith('local') ? 'local' : 'openai',
      model: generated.model,
      inputTokens: generated.usage.inputTokens,
      outputTokens: generated.usage.outputTokens,
      providerRequestId: generated.providerRequestId ?? null,
      latencyMs: Date.now() - startedAt,
      success: true,
    });

    return result;
  }

  async getSource(
    workspaceId: string,
    messageId: string,
    sourceId: string,
    userId: string,
  ): Promise<MessageSource> {
    await this.workspacesService.get(workspaceId, userId);
    const source = await this.repository.findSourceForUser(
      workspaceId,
      messageId,
      sourceId,
      userId,
    );

    if (!source) {
      throw new NotFoundException('Source not found');
    }

    return source;
  }

  private async saveAnswer(
    userMessage: Message,
    text: string,
    answerStatus: 'answered' | 'insufficient_evidence' | 'needs_human_review',
    model: string | null,
    cited: Array<{
      chunkId: string;
      documentId: string;
      documentVersionId: string;
      documentTitle: string;
      filename: string;
      content: string;
      pageStart: number | null;
      pageEnd: number | null;
      headingPath: string[];
    }>,
    usage: { inputTokens: number; outputTokens: number },
  ): Promise<AskResult> {
    const answer = await this.repository.createAnswer(
      {
        conversationId: userMessage.conversationId,
        role: 'assistant',
        content: text,
        answerStatus,
        providerModel: model,
      },
      cited.map((chunk, index) => ({
        chunk: { ...chunk, chunkIndex: 0, score: 0 },
        sourceOrder: index + 1,
      })),
    );

    return {
      userMessage,
      assistantMessage: answer.message,
      sources: answer.sources,
      usage: { ...usage, model: model ?? 'none' },
    };
  }

  private async replayAnswer(userMessage: Message): Promise<AskResult> {
    const assistantMessage =
      await this.repository.findAssistantAfter(userMessage);

    if (!assistantMessage) {
      throw new ConflictException('ANSWER_NOT_AVAILABLE');
    }

    const sources = await this.repository.listSources(assistantMessage.id);
    return {
      userMessage,
      assistantMessage,
      sources,
      usage: {
        model: assistantMessage.providerModel ?? 'unknown',
        inputTokens: 0,
        outputTokens: 0,
      },
    };
  }

  private isUniqueViolation(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }

    const record = error as { code?: string; cause?: { code?: string } };
    return (record.code ?? record.cause?.code) === '23505';
  }
}
