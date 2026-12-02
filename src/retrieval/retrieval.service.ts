import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, cosineDistance, eq, lt, sql } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { documentChunks } from '../database/schema/chunks.schema.js';
import { documents } from '../database/schema/documents.schema.js';
import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from '../infrastructure/ai/embedding.types.js';
import type { RetrievalQuery, RetrievedChunk } from './retrieval.types.js';

@Injectable()
export class RetrievalService {
  private readonly defaultLimit: number;
  private readonly defaultMinScore: number;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
    configService: ConfigService,
  ) {
    this.defaultLimit = configService.get<number>('RETRIEVAL_TOP_K') ?? 6;
    this.defaultMinScore =
      configService.get<number>('RETRIEVAL_MIN_SCORE') ?? 0.2;
  }

  async retrieve(query: RetrievalQuery): Promise<RetrievedChunk[]> {
    const embedded = await this.embeddings.embed([query.query]);
    const vector = embedded.vectors[0];

    if (!vector) {
      return [];
    }

    const limit = Math.min(query.limit ?? this.defaultLimit, 50);
    const minScore = query.minScore ?? this.defaultMinScore;
    const distance = cosineDistance(documentChunks.embedding, vector);
    const score = sql<number>`1 - (${distance})`;

    return this.db
      .select({
        chunkId: documentChunks.id,
        documentId: documentChunks.documentId,
        documentVersionId: documentChunks.documentVersionId,
        documentTitle: documents.title,
        filename: documents.filename,
        content: documentChunks.content,
        chunkIndex: documentChunks.chunkIndex,
        pageStart: documentChunks.pageStart,
        pageEnd: documentChunks.pageEnd,
        headingPath: documentChunks.headingPath,
        score,
      })
      .from(documentChunks)
      .innerJoin(
        documents,
        and(
          eq(documents.id, documentChunks.documentId),
          eq(documents.workspaceId, query.workspaceId),
          eq(documents.knowledgeBaseId, query.knowledgeBaseId),
          eq(documents.status, 'active'),
          eq(
            documents.currentPublishedVersionId,
            documentChunks.documentVersionId,
          ),
        ),
      )
      .where(
        and(
          eq(documentChunks.workspaceId, query.workspaceId),
          eq(documentChunks.knowledgeBaseId, query.knowledgeBaseId),
          lt(distance, 1 - minScore),
        ),
      )
      .orderBy(distance)
      .limit(limit);
  }
}
