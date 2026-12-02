import { Inject, Injectable } from '@nestjs/common';
import { and, countDistinct, eq, gte, lte, sql, sum } from 'drizzle-orm';
import { DRIZZLE } from '../database/database.constants.js';
import type { Database } from '../database/database.types.js';
import { aiUsageEvents } from '../database/schema/usage.schema.js';
import {
  documentVersions,
  documents,
} from '../database/schema/documents.schema.js';

export interface UsageSummary {
  embeddingInputTokens: number;
  embeddingRequests: number;
  generationInputTokens: number;
  generationOutputTokens: number;
  generationRequests: number;
  documentCount: number;
  storageBytes: number;
}

@Injectable()
export class UsageRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async record(input: {
    workspaceId: string;
    userId?: string | null;
    messageId?: string | null;
    operation: 'embedding' | 'generation';
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    providerRequestId?: string | null;
    latencyMs: number;
    success: boolean;
    errorCode?: string | null;
  }): Promise<void> {
    await this.db.insert(aiUsageEvents).values(input);
  }

  async summary(
    workspaceId: string,
    from?: Date,
    to?: Date,
  ): Promise<UsageSummary> {
    const filters = [eq(aiUsageEvents.workspaceId, workspaceId)];

    if (from) {
      filters.push(gte(aiUsageEvents.createdAt, from));
    }

    if (to) {
      filters.push(lte(aiUsageEvents.createdAt, to));
    }

    const [usage] = await this.db
      .select({
        embeddingInputTokens: sql<number>`coalesce(sum(case when ${aiUsageEvents.operation} = 'embedding' then ${aiUsageEvents.inputTokens} else 0 end), 0)::int`,
        embeddingRequests: sql<number>`count(*) filter (where ${aiUsageEvents.operation} = 'embedding')::int`,
        generationInputTokens: sql<number>`coalesce(sum(case when ${aiUsageEvents.operation} = 'generation' then ${aiUsageEvents.inputTokens} else 0 end), 0)::int`,
        generationOutputTokens: sql<number>`coalesce(sum(case when ${aiUsageEvents.operation} = 'generation' then ${aiUsageEvents.outputTokens} else 0 end), 0)::int`,
        generationRequests: sql<number>`count(*) filter (where ${aiUsageEvents.operation} = 'generation')::int`,
      })
      .from(aiUsageEvents)
      .where(and(...filters));

    const [docs] = await this.db
      .select({
        documentCount: countDistinct(documents.id),
        storageBytes: sum(documentVersions.sizeBytes),
      })
      .from(documents)
      .leftJoin(documentVersions, eq(documentVersions.documentId, documents.id))
      .where(eq(documents.workspaceId, workspaceId));

    return {
      embeddingInputTokens: Number(usage?.embeddingInputTokens ?? 0),
      embeddingRequests: Number(usage?.embeddingRequests ?? 0),
      generationInputTokens: Number(usage?.generationInputTokens ?? 0),
      generationOutputTokens: Number(usage?.generationOutputTokens ?? 0),
      generationRequests: Number(usage?.generationRequests ?? 0),
      documentCount: Number(docs?.documentCount ?? 0),
      storageBytes: Number(docs?.storageBytes ?? 0),
    };
  }
}
