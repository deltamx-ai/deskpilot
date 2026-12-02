import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import {
  conversations,
  messages,
} from '../database/schema/conversations.schema.js';
import { answerFeedback } from '../database/schema/feedback.schema.js';
import type { AnswerFeedback } from '../database/schema/feedback.schema.js';

@Injectable()
export class FeedbackRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findAssistantMessageForUser(
    workspaceId: string,
    messageId: string,
    userId: string,
  ) {
    const [row] = await this.db
      .select({ message: messages, conversation: conversations })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(
        and(
          eq(messages.id, messageId),
          eq(messages.role, 'assistant'),
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.createdBy, userId),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  async upsert(input: {
    workspaceId: string;
    messageId: string;
    userId: string;
    rating: 'positive' | 'negative';
    reason?:
      | 'answer_incorrect'
      | 'source_irrelevant'
      | 'source_outdated'
      | 'missing_information'
      | 'answer_unclear'
      | 'other'
      | null;
    comment?: string | null;
  }): Promise<AnswerFeedback> {
    const [feedback] = await this.db
      .insert(answerFeedback)
      .values(input)
      .onConflictDoUpdate({
        target: [answerFeedback.messageId, answerFeedback.userId],
        set: {
          rating: input.rating,
          reason: input.reason ?? null,
          comment: input.comment ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!feedback) {
      throw new Error('Feedback upsert returned no row');
    }

    return feedback;
  }

  async findForUser(
    workspaceId: string,
    messageId: string,
    userId: string,
  ): Promise<AnswerFeedback | null> {
    const [feedback] = await this.db
      .select()
      .from(answerFeedback)
      .where(
        and(
          eq(answerFeedback.workspaceId, workspaceId),
          eq(answerFeedback.messageId, messageId),
          eq(answerFeedback.userId, userId),
        ),
      )
      .limit(1);

    return feedback ?? null;
  }
}
