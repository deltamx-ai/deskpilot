import { Inject, Injectable, Logger } from '@nestjs/common';
import { StorageService } from '../infrastructure/storage/storage.service.js';
import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from '../infrastructure/ai/embedding.types.js';
import { chunkDocument } from './chunker.js';
import { IngestionRepository } from './ingestion.repository.js';
import { UsageService } from '../usage/usage.service.js';
import type { IngestionJobData } from './ingestion.types.js';
import { parseDocument } from './parser.js';

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    private readonly repository: IngestionRepository,
    private readonly storage: StorageService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
    private readonly usageService: UsageService,
  ) {}

  async process(job: IngestionJobData): Promise<void> {
    const context = await this.repository.findContext(
      job.workspaceId,
      job.documentId,
      job.documentVersionId,
      job.runId,
    );

    if (!context) {
      throw new Error('Ingestion context not found');
    }

    await this.repository.markProcessing(job.documentVersionId, job.runId);

    try {
      const buffer = await this.storage.read(context.storageKey);
      const parsed = await parseDocument(context.mimeType, buffer);
      const chunks = chunkDocument(parsed);

      if (chunks.length === 0) {
        throw new Error('Document produced no text chunks');
      }

      const embeddingStartedAt = Date.now();
      const embedded = await this.embeddings.embed(
        chunks.map((chunk) => chunk.content),
      );

      await this.usageService.recordEmbedding({
        workspaceId: context.workspaceId,
        userId: context.createdBy,
        provider: embedded.model.startsWith('local') ? 'local' : 'openai',
        model: embedded.model,
        inputTokens: embedded.usage?.totalTokens ?? 0,
        latencyMs: Date.now() - embeddingStartedAt,
        success: true,
      });

      if (embedded.vectors.length !== chunks.length) {
        throw new Error('Embedding count does not match chunk count');
      }

      await this.repository.complete(
        context,
        job.runId,
        chunks.map((chunk, index) => ({
          ...chunk,
          embedding: embedded.vectors[index]!,
        })),
        embedded.model,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown ingestion error';
      this.logger.error(
        `Ingestion failed for version ${job.documentVersionId}: ${message}`,
      );
      await this.repository.fail(
        context,
        job.runId,
        'INGESTION_FAILED',
        message,
      );
      throw error;
    }
  }
}
