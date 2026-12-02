import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  vector,
} from 'drizzle-orm/pg-core';
import { documents, documentVersions } from './documents.schema.js';
import { knowledgeBases } from './knowledge-bases.schema.js';
import { workspaces } from './workspaces.schema.js';

export const documentChunks = pgTable(
  'document_chunks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    knowledgeBaseId: uuid('knowledge_base_id')
      .notNull()
      .references(() => knowledgeBases.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    documentVersionId: uuid('document_version_id')
      .notNull()
      .references(() => documentVersions.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    content: text('content').notNull(),
    tokenCount: integer('token_count').notNull(),
    pageStart: integer('page_start'),
    pageEnd: integer('page_end'),
    headingPath: jsonb('heading_path').$type<string[]>().notNull().default([]),
    embedding: vector('embedding', { dimensions: 1536 }).notNull(),
    embeddingModel: varchar('embedding_model', { length: 100 }).notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('document_chunks_version_index_unique').on(
      table.documentVersionId,
      table.chunkIndex,
    ),
    index('document_chunks_workspace_idx').on(table.workspaceId),
    index('document_chunks_version_idx').on(table.documentVersionId),
    index('document_chunks_embedding_hnsw').using(
      'hnsw',
      table.embedding.op('vector_cosine_ops'),
    ),
    foreignKey({
      name: 'document_chunks_workspace_kb_fk',
      columns: [table.workspaceId, table.knowledgeBaseId],
      foreignColumns: [knowledgeBases.workspaceId, knowledgeBases.id],
    }),
    foreignKey({
      name: 'document_chunks_workspace_document_fk',
      columns: [table.workspaceId, table.documentId],
      foreignColumns: [documents.workspaceId, documents.id],
    }),
    foreignKey({
      name: 'document_chunks_document_version_fk',
      columns: [table.documentId, table.documentVersionId],
      foreignColumns: [documentVersions.documentId, documentVersions.id],
    }),
  ],
);

export type DocumentChunk = typeof documentChunks.$inferSelect;
export type NewDocumentChunk = typeof documentChunks.$inferInsert;
