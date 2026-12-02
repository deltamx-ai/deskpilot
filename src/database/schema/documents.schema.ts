import {
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { knowledgeBases } from './knowledge-bases.schema.js';
import { users } from './users.schema.js';
import { workspaces } from './workspaces.schema.js';

export const documentStatus = pgEnum('document_status', ['active', 'archived']);

export const documentVersionStatus = pgEnum('document_version_status', [
  'uploaded',
  'queued',
  'processing',
  'ready_for_review',
  'published',
  'failed',
  'archived',
  'deleted',
]);

export const ingestionRunStatus = pgEnum('ingestion_run_status', [
  'queued',
  'parsing',
  'chunking',
  'embedding',
  'ready_for_review',
  'completed',
  'failed',
]);

export const ingestionRunStage = pgEnum('ingestion_run_stage', [
  'queued',
  'parsing',
  'chunking',
  'embedding',
  'ready_for_review',
  'completed',
  'failed',
]);

export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    knowledgeBaseId: uuid('knowledge_base_id')
      .notNull()
      .references(() => knowledgeBases.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    filename: varchar('filename', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    status: documentStatus('status').notNull().default('active'),
    currentPublishedVersionId: uuid('current_published_version_id'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    archivedAt: timestamp('archived_at', {
      withTimezone: true,
      mode: 'date',
    }),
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
    index('documents_workspace_kb_idx').on(
      table.workspaceId,
      table.knowledgeBaseId,
      table.status,
    ),
    index('documents_workspace_idx').on(table.workspaceId),
    uniqueIndex('documents_workspace_id_unique').on(
      table.workspaceId,
      table.id,
    ),
    foreignKey({
      name: 'documents_workspace_kb_fk',
      columns: [table.workspaceId, table.knowledgeBaseId],
      foreignColumns: [knowledgeBases.workspaceId, knowledgeBases.id],
    }),
  ],
);

export const documentVersions = pgTable(
  'document_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    status: documentVersionStatus('status').notNull().default('queued'),
    storageKey: text('storage_key').notNull(),
    originalFilename: varchar('original_filename', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    fileHash: varchar('file_hash', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    publishedAt: timestamp('published_at', {
      withTimezone: true,
      mode: 'date',
    }),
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
    uniqueIndex('document_versions_document_version_unique').on(
      table.documentId,
      table.versionNumber,
    ),
    index('document_versions_document_idx').on(table.documentId),
    uniqueIndex('document_versions_document_id_unique').on(
      table.documentId,
      table.id,
    ),
    index('document_versions_status_idx').on(table.status),
  ],
);

export const ingestionRuns = pgTable(
  'ingestion_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    documentVersionId: uuid('document_version_id')
      .notNull()
      .references(() => documentVersions.id, { onDelete: 'cascade' }),
    status: ingestionRunStatus('status').notNull().default('queued'),
    stage: ingestionRunStage('stage').notNull().default('queued'),
    progressCompleted: integer('progress_completed').notNull().default(0),
    progressTotal: integer('progress_total').notNull().default(0),
    errorCode: varchar('error_code', { length: 100 }),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at', {
      withTimezone: true,
      mode: 'date',
    }),
    finishedAt: timestamp('finished_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('ingestion_runs_workspace_idx').on(table.workspaceId, table.status),
    index('ingestion_runs_version_idx').on(table.documentVersionId),
    foreignKey({
      name: 'ingestion_runs_workspace_document_fk',
      columns: [table.workspaceId, table.documentId],
      foreignColumns: [documents.workspaceId, documents.id],
    }),
    foreignKey({
      name: 'ingestion_runs_document_version_fk',
      columns: [table.documentId, table.documentVersionId],
      foreignColumns: [documentVersions.documentId, documentVersions.id],
    }),
  ],
);

export type Document = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;
export type DocumentVersion = typeof documentVersions.$inferSelect;
export type NewDocumentVersion = typeof documentVersions.$inferInsert;
export type IngestionRun = typeof ingestionRuns.$inferSelect;
export type NewIngestionRun = typeof ingestionRuns.$inferInsert;
