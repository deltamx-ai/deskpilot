import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { documentChunks } from '../database/schema/chunks.schema.js';
import {
  documentVersions,
  documents,
  ingestionRuns,
} from '../database/schema/documents.schema.js';
import type {
  Document,
  DocumentVersion,
  IngestionRun,
} from '../database/schema/documents.schema.js';
import type {
  CreateDocumentInput,
  CreateVersionInput,
  DocumentDetail,
  UploadResult,
} from './documents.types.js';

@Injectable()
export class DocumentsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async createDocument(input: CreateDocumentInput): Promise<UploadResult> {
    return this.db.transaction(async (tx) => {
      const [document] = await tx
        .insert(documents)
        .values({
          id: input.documentId,
          workspaceId: input.workspaceId,
          knowledgeBaseId: input.knowledgeBaseId,
          title: input.title,
          description: input.description ?? null,
          filename: input.filename,
          mimeType: input.mimeType,
          status: 'active',
          createdBy: input.createdBy,
        })
        .returning();

      if (!document) {
        throw new Error('Document insert returned no row');
      }

      const [version] = await tx
        .insert(documentVersions)
        .values({
          id: input.versionId,
          documentId: document.id,
          versionNumber: 1,
          status: 'queued',
          storageKey: input.storageKey,
          originalFilename: input.filename,
          mimeType: input.mimeType,
          fileHash: input.fileHash,
          sizeBytes: input.sizeBytes,
          createdBy: input.createdBy,
        })
        .returning();

      if (!version) {
        throw new Error('Document version insert returned no row');
      }

      const [run] = await tx
        .insert(ingestionRuns)
        .values({
          id: input.ingestionRunId,
          workspaceId: input.workspaceId,
          documentId: document.id,
          documentVersionId: version.id,
          status: 'queued',
          stage: 'queued',
        })
        .returning();

      if (!run) {
        throw new Error('Ingestion run insert returned no row');
      }

      return { document, version, ingestionRun: run };
    });
  }

  async createVersion(input: CreateVersionInput): Promise<UploadResult> {
    return this.db.transaction(async (tx) => {
      const [document] = await tx
        .select()
        .from(documents)
        .where(
          and(
            eq(documents.workspaceId, input.workspaceId),
            eq(documents.id, input.documentId),
          ),
        )
        .for('update')
        .limit(1);

      if (!document) {
        throw new Error('Document not found');
      }

      const [latest] = await tx
        .select({ versionNumber: documentVersions.versionNumber })
        .from(documentVersions)
        .where(eq(documentVersions.documentId, document.id))
        .orderBy(desc(documentVersions.versionNumber))
        .limit(1);

      const [version] = await tx
        .insert(documentVersions)
        .values({
          id: input.versionId,
          documentId: document.id,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          status: 'queued',
          storageKey: input.storageKey,
          originalFilename: input.filename,
          mimeType: input.mimeType,
          fileHash: input.fileHash,
          sizeBytes: input.sizeBytes,
          createdBy: input.createdBy,
        })
        .returning();

      if (!version) {
        throw new Error('Document version insert returned no row');
      }

      const [run] = await tx
        .insert(ingestionRuns)
        .values({
          id: input.ingestionRunId,
          workspaceId: input.workspaceId,
          documentId: document.id,
          documentVersionId: version.id,
          status: 'queued',
          stage: 'queued',
        })
        .returning();

      if (!run) {
        throw new Error('Ingestion run insert returned no row');
      }

      return { document, version, ingestionRun: run };
    });
  }

  async listForKnowledgeBase(
    workspaceId: string,
    knowledgeBaseId: string,
    status?: 'active' | 'archived',
  ): Promise<Document[]> {
    const conditions = [
      eq(documents.workspaceId, workspaceId),
      eq(documents.knowledgeBaseId, knowledgeBaseId),
    ];

    if (status) {
      conditions.push(eq(documents.status, status));
    }

    return this.db
      .select()
      .from(documents)
      .where(and(...conditions))
      .orderBy(documents.createdAt);
  }

  async findDocument(
    workspaceId: string,
    documentId: string,
  ): Promise<Document | null> {
    const [document] = await this.db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          eq(documents.id, documentId),
        ),
      )
      .limit(1);

    return document ?? null;
  }

  async findDocumentDetail(
    workspaceId: string,
    documentId: string,
  ): Promise<DocumentDetail | null> {
    const document = await this.findDocument(workspaceId, documentId);

    if (!document) {
      return null;
    }

    const [latestVersion] = await this.db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.documentId, documentId))
      .orderBy(desc(documentVersions.versionNumber))
      .limit(1);

    const currentPublishedVersion = document.currentPublishedVersionId
      ? await this.findVersionById(
          documentId,
          document.currentPublishedVersionId,
        )
      : null;

    return {
      document,
      latestVersion: latestVersion ?? null,
      currentPublishedVersion,
    };
  }

  async listVersions(
    workspaceId: string,
    documentId: string,
  ): Promise<DocumentVersion[]> {
    const document = await this.findDocument(workspaceId, documentId);

    if (!document) {
      return [];
    }

    return this.db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.documentId, documentId))
      .orderBy(desc(documentVersions.versionNumber));
  }

  async findVersion(
    workspaceId: string,
    documentId: string,
    versionId: string,
  ): Promise<DocumentVersion | null> {
    const document = await this.findDocument(workspaceId, documentId);

    if (!document) {
      return null;
    }

    return this.findVersionById(documentId, versionId);
  }

  async findLatestVersion(documentId: string): Promise<DocumentVersion | null> {
    const [version] = await this.db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.documentId, documentId))
      .orderBy(desc(documentVersions.versionNumber))
      .limit(1);

    return version ?? null;
  }

  async findIngestionRun(
    workspaceId: string,
    runId: string,
  ): Promise<IngestionRun | null> {
    const [run] = await this.db
      .select()
      .from(ingestionRuns)
      .where(
        and(
          eq(ingestionRuns.workspaceId, workspaceId),
          eq(ingestionRuns.id, runId),
        ),
      )
      .limit(1);

    return run ?? null;
  }

  async archiveDocument(
    workspaceId: string,
    documentId: string,
  ): Promise<Document | null> {
    const [document] = await this.db
      .update(documents)
      .set({ status: 'archived', archivedAt: new Date() })
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          eq(documents.id, documentId),
          eq(documents.status, 'active'),
        ),
      )
      .returning();

    return document ?? null;
  }

  async markEnqueueFailure(
    runId: string,
    versionId: string,
    errorMessage: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(documentVersions)
        .set({ status: 'failed' })
        .where(eq(documentVersions.id, versionId));
      await tx
        .update(ingestionRuns)
        .set({
          status: 'failed',
          stage: 'failed',
          errorCode: 'INGESTION_QUEUE_UNAVAILABLE',
          errorMessage: errorMessage.slice(0, 2_000),
          finishedAt: new Date(),
        })
        .where(eq(ingestionRuns.id, runId));
    });
  }

  async retryVersion(
    workspaceId: string,
    documentId: string,
    versionId: string,
    runId: string,
  ): Promise<IngestionRun> {
    return this.db.transaction(async (tx) => {
      const [version] = await tx
        .select()
        .from(documentVersions)
        .where(
          and(
            eq(documentVersions.documentId, documentId),
            eq(documentVersions.id, versionId),
          ),
        )
        .for('update')
        .limit(1);

      if (!version) {
        throw new Error('Version not found');
      }

      if (version.status !== 'failed') {
        throw new Error('VERSION_NOT_FAILED');
      }

      await tx
        .update(documentVersions)
        .set({ status: 'queued' })
        .where(eq(documentVersions.id, versionId));

      const [run] = await tx
        .insert(ingestionRuns)
        .values({
          id: runId,
          workspaceId,
          documentId,
          documentVersionId: versionId,
          status: 'queued',
          stage: 'queued',
        })
        .returning();

      if (!run) {
        throw new Error('Ingestion run insert returned no row');
      }

      return run;
    });
  }

  async publishVersion(
    workspaceId: string,
    documentId: string,
    versionId: string,
  ): Promise<DocumentVersion> {
    return this.db.transaction(async (tx) => {
      const [document] = await tx
        .select()
        .from(documents)
        .where(
          and(
            eq(documents.workspaceId, workspaceId),
            eq(documents.id, documentId),
            eq(documents.status, 'active'),
          ),
        )
        .for('update')
        .limit(1);

      if (!document) {
        throw new Error('Document not found');
      }

      const [version] = await tx
        .select()
        .from(documentVersions)
        .where(
          and(
            eq(documentVersions.documentId, documentId),
            eq(documentVersions.id, versionId),
          ),
        )
        .for('update')
        .limit(1);

      if (!version) {
        throw new Error('Version not found');
      }

      if (version.status !== 'ready_for_review') {
        throw new Error('VERSION_NOT_READY_FOR_REVIEW');
      }

      const [chunkCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(documentChunks)
        .where(eq(documentChunks.documentVersionId, versionId));

      if (!chunkCount || chunkCount.count === 0) {
        throw new Error('VERSION_HAS_NO_CHUNKS');
      }

      await tx
        .update(documentVersions)
        .set({ status: 'archived' })
        .where(
          and(
            eq(documentVersions.documentId, documentId),
            eq(documentVersions.status, 'published'),
          ),
        );

      const [published] = await tx
        .update(documentVersions)
        .set({
          status: 'published',
          publishedAt: new Date(),
        })
        .where(eq(documentVersions.id, versionId))
        .returning();

      if (!published) {
        throw new Error('Version publish update returned no row');
      }

      await tx
        .update(documents)
        .set({ currentPublishedVersionId: versionId })
        .where(eq(documents.id, documentId));

      return published;
    });
  }

  async listChunks(
    documentId: string,
    versionId: string,
  ): Promise<Array<typeof documentChunks.$inferSelect>> {
    return this.db
      .select()
      .from(documentChunks)
      .where(
        and(
          eq(documentChunks.documentId, documentId),
          eq(documentChunks.documentVersionId, versionId),
        ),
      )
      .orderBy(documentChunks.chunkIndex);
  }

  private async findVersionById(
    documentId: string,
    versionId: string,
  ): Promise<DocumentVersion | null> {
    const [version] = await this.db
      .select()
      .from(documentVersions)
      .where(
        and(
          eq(documentVersions.documentId, documentId),
          eq(documentVersions.id, versionId),
        ),
      )
      .limit(1);

    return version ?? null;
  }
}
