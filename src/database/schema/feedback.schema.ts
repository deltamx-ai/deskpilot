import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { messages } from './conversations.schema.js';
import { users } from './users.schema.js';
import { workspaces } from './workspaces.schema.js';

export const feedbackRating = pgEnum('feedback_rating', [
  'positive',
  'negative',
]);

export const feedbackReason = pgEnum('feedback_reason', [
  'answer_incorrect',
  'source_irrelevant',
  'source_outdated',
  'missing_information',
  'answer_unclear',
  'other',
]);

export const answerFeedback = pgTable(
  'answer_feedback',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    rating: feedbackRating('rating').notNull(),
    reason: feedbackReason('reason'),
    comment: text('comment'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('answer_feedback_message_user_unique').on(
      table.messageId,
      table.userId,
    ),
    index('answer_feedback_workspace_idx').on(table.workspaceId),
  ],
);

export type AnswerFeedback = typeof answerFeedback.$inferSelect;
export type NewAnswerFeedback = typeof answerFeedback.$inferInsert;
