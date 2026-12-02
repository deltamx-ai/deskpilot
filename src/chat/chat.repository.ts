import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import {
  conversations,
  messages,
  messageSources,
} from '../database/schema/conversations.schema.js';
import type {
  Conversation,
  Message,
  MessageSource,
} from '../database/schema/conversations.schema.js';
import type {
  CreateConversationInput,
  CreateMessageInput,
  CreateSourceInput,
} from './chat.types.js';

@Injectable()
export class ChatRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async createConversation(
    input: CreateConversationInput,
  ): Promise<Conversation> {
    const [conversation] = await this.db
      .insert(conversations)
      .values(input)
      .returning();

    if (!conversation) {
      throw new Error('Conversation insert returned no row');
    }

    return conversation;
  }

  async listConversations(
    workspaceId: string,
    userId: string,
  ): Promise<Conversation[]> {
    return this.db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.createdBy, userId),
        ),
      )
      .orderBy(desc(conversations.updatedAt));
  }

  async findConversation(
    workspaceId: string,
    conversationId: string,
    userId: string,
  ): Promise<Conversation | null> {
    const [conversation] = await this.db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.id, conversationId),
          eq(conversations.createdBy, userId),
        ),
      )
      .limit(1);

    return conversation ?? null;
  }

  async listMessages(conversationId: string): Promise<Message[]> {
    return this.db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.createdAt), asc(messages.id));
  }

  async findMessage(
    conversationId: string,
    messageId: string,
  ): Promise<Message | null> {
    const [message] = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.id, messageId),
        ),
      )
      .limit(1);

    return message ?? null;
  }

  async createMessage(input: CreateMessageInput): Promise<Message> {
    const [message] = await this.db
      .insert(messages)
      .values({
        conversationId: input.conversationId,
        role: input.role,
        content: input.content,
        answerStatus: input.answerStatus ?? null,
        providerModel: input.providerModel ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
      })
      .returning();

    if (!message) {
      throw new Error('Message insert returned no row');
    }

    await this.db
      .update(conversations)
      .set({ updatedAt: new Date() })
      .where(eq(conversations.id, input.conversationId));

    return message;
  }

  async findUserMessageByKey(
    conversationId: string,
    idempotencyKey: string,
  ): Promise<Message | null> {
    const [message] = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);

    return message ?? null;
  }

  async findAssistantAfter(userMessage: Message): Promise<Message | null> {
    const [message] = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, userMessage.conversationId),
          eq(messages.role, 'assistant'),
          gte(messages.createdAt, userMessage.createdAt),
        ),
      )
      .orderBy(asc(messages.createdAt), asc(messages.id))
      .limit(1);

    return message ?? null;
  }

  async createAnswer(
    input: CreateMessageInput,
    sources: CreateSourceInput[],
  ): Promise<{ message: Message; sources: MessageSource[] }> {
    return this.db.transaction(async (tx) => {
      const [message] = await tx
        .insert(messages)
        .values({
          conversationId: input.conversationId,
          role: 'assistant',
          content: input.content,
          answerStatus: input.answerStatus ?? null,
          providerModel: input.providerModel ?? null,
        })
        .returning();

      if (!message) {
        throw new Error('Assistant message insert returned no row');
      }

      const createdSources: MessageSource[] = [];

      for (const source of sources) {
        const [row] = await tx
          .insert(messageSources)
          .values({
            messageId: message.id,
            chunkId: source.chunk.chunkId,
            documentId: source.chunk.documentId,
            documentVersionId: source.chunk.documentVersionId,
            sourceOrder: source.sourceOrder,
            documentTitle: source.chunk.documentTitle,
            filename: source.chunk.filename,
            excerpt: source.chunk.content.slice(0, 2_000),
            pageStart: source.chunk.pageStart,
            pageEnd: source.chunk.pageEnd,
            headingPath: source.chunk.headingPath,
          })
          .returning();

        if (row) {
          createdSources.push(row);
        }
      }

      await tx
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, input.conversationId));

      return { message, sources: createdSources };
    });
  }

  async listSources(messageId: string): Promise<MessageSource[]> {
    return this.db
      .select()
      .from(messageSources)
      .where(eq(messageSources.messageId, messageId))
      .orderBy(asc(messageSources.sourceOrder));
  }

  async findSourceForUser(
    workspaceId: string,
    messageId: string,
    sourceId: string,
    userId: string,
  ): Promise<MessageSource | null> {
    const [row] = await this.db
      .select({ source: messageSources })
      .from(messageSources)
      .innerJoin(messages, eq(messages.id, messageSources.messageId))
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(
        and(
          eq(messageSources.id, sourceId),
          eq(messageSources.messageId, messageId),
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.createdBy, userId),
        ),
      )
      .limit(1);

    return row?.source ?? null;
  }
}
