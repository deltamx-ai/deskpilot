import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { documentChunks } from './chunks.schema.js';
import { knowledgeBases } from './knowledge-bases.schema.js';
import { users } from './users.schema.js';
import { workspaces } from './workspaces.schema.js';

export const messageRole = pgEnum('message_role', ['user', 'assistant']);

export const answerStatus = pgEnum('answer_status', [
  'answered',
  'insufficient_evidence',
  'needs_human_review',
  'failed',
]);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    knowledgeBaseId: uuid('knowledge_base_id')
      .notNull()
      .references(() => knowledgeBases.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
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
    index('conversations_workspace_creator_idx').on(
      table.workspaceId,
      table.createdBy,
    ),
    index('conversations_kb_idx').on(table.knowledgeBaseId),
    foreignKey({
      name: 'conversations_workspace_kb_fk',
      columns: [table.workspaceId, table.knowledgeBaseId],
      foreignColumns: [knowledgeBases.workspaceId, knowledgeBases.id],
    }),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: messageRole('role').notNull(),
    content: text('content').notNull(),
    answerStatus: answerStatus('answer_status'),
    providerModel: varchar('provider_model', { length: 100 }),
    idempotencyKey: varchar('idempotency_key', { length: 200 }),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('messages_conversation_created_idx').on(
      table.conversationId,
      table.createdAt,
    ),
    uniqueIndex('messages_conversation_idempotency_unique').on(
      table.conversationId,
      table.idempotencyKey,
    ),
  ],
);

export const messageSources = pgTable(
  'message_sources',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    chunkId: uuid('chunk_id')
      .notNull()
      .references(() => documentChunks.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id').notNull(),
    documentVersionId: uuid('document_version_id').notNull(),
    sourceOrder: integer('source_order').notNull(),
    documentTitle: varchar('document_title', { length: 255 }).notNull(),
    filename: varchar('filename', { length: 255 }).notNull(),
    excerpt: text('excerpt').notNull(),
    pageStart: integer('page_start'),
    pageEnd: integer('page_end'),
    headingPath: jsonb('heading_path').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('message_sources_message_order_unique').on(
      table.messageId,
      table.sourceOrder,
    ),
  ],
);

export type Conversation = typeof conversations.$inferSelect;
export type NewConversation = typeof conversations.$inferInsert;
export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;
export type MessageSource = typeof messageSources.$inferSelect;
export type NewMessageSource = typeof messageSources.$inferInsert;
