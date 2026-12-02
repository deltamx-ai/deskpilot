import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { documentChunks } from '../database/schema/chunks.schema.js';
import {
  documentVersions,
  documents,
  ingestionRuns,
} from '../database/schema/documents.schema.js';
import type { IngestionContext } from './ingestion.types.js';
import type { ChunkDraft } from './parsing.types.js';

@Injectable()
export class IngestionRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findContext(
    workspaceId: string,
    documentId: string,
    documentVersionId: string,
    runId: string,
  ): Promise<IngestionContext | null> {
    const [row] = await this.db
      .select({
        workspaceId: documents.workspaceId,
        knowledgeBaseId: documents.knowledgeBaseId,
        createdBy: documents.createdBy,
        documentId: documents.id,
        documentVersionId: documentVersions.id,
        storageKey: documentVersions.storageKey,
        mimeType: documentVersions.mimeType,
      })
      .from(documents)
      .innerJoin(
        documentVersions,
        eq(documentVersions.documentId, documents.id),
      )
      .innerJoin(
        ingestionRuns,
        eq(ingestionRuns.documentVersionId, documentVersions.id),
      )
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          eq(documents.id, documentId),
          eq(documentVersions.id, documentVersionId),
          eq(ingestionRuns.id, runId),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  async markProcessing(
    documentVersionId: string,
    runId: string,
  ): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      await tx
        .update(documentVersions)
        .set({ status: 'processing' })
        .where(eq(documentVersions.id, documentVersionId));
      await tx
        .update(ingestionRuns)
        .set({
          status: 'parsing',
          stage: 'parsing',
          startedAt: now,
        })
        .where(eq(ingestionRuns.id, runId));
    });
  }

  async complete(
    context: IngestionContext,
    runId: string,
    chunks: Array<ChunkDraft & { embedding: number[] }>,
    embeddingModel: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(documentChunks)
        .where(eq(documentChunks.documentVersionId, context.documentVersionId));

      if (chunks.length > 0) {
        await tx.insert(documentChunks).values(
          chunks.map((chunk, index) => ({
            workspaceId: context.workspaceId,
            knowledgeBaseId: context.knowledgeBaseId,
            documentId: context.documentId,
            documentVersionId: context.documentVersionId,
            chunkIndex: index,
            content: chunk.content,
            tokenCount: chunk.tokenCount,
            pageStart: chunk.pageStart,
            pageEnd: chunk.pageEnd,
            headingPath: chunk.headingPath,
            embedding: chunk.embedding,
            embeddingModel,
          })),
        );
      }

      await tx
        .update(documentVersions)
        .set({ status: 'ready_for_review' })
        .where(eq(documentVersions.id, context.documentVersionId));
      await tx
        .update(ingestionRuns)
        .set({
          status: 'ready_for_review',
          stage: 'ready_for_review',
          progressCompleted: chunks.length,
          progressTotal: chunks.length,
          finishedAt: new Date(),
        })
        .where(eq(ingestionRuns.id, runId));
    });
  }

  async fail(
    context: IngestionContext,
    runId: string,
    errorCode: string,
    errorMessage: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(documentVersions)
        .set({ status: 'failed' })
        .where(eq(documentVersions.id, context.documentVersionId));
      await tx
        .update(ingestionRuns)
        .set({
          status: 'failed',
          stage: 'failed',
          errorCode,
          errorMessage: errorMessage.slice(0, 2_000),
          finishedAt: new Date(),
        })
        .where(eq(ingestionRuns.id, runId));
    });
  }
}
