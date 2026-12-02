import { Injectable } from '@nestjs/common';
import { UsageRepository, type UsageSummary } from './usage.repository.js';

@Injectable()
export class UsageService {
  constructor(private readonly repository: UsageRepository) {}

  recordGeneration(input: {
    workspaceId: string;
    userId: string;
    messageId: string;
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    providerRequestId?: string | null;
    latencyMs: number;
    success: boolean;
    errorCode?: string | null;
  }): Promise<void> {
    return this.repository.record({
      ...input,
      operation: 'generation',
    });
  }

  recordEmbedding(input: {
    workspaceId: string;
    userId?: string | null;
    provider: string;
    model: string;
    inputTokens: number;
    latencyMs: number;
    success: boolean;
    errorCode?: string | null;
  }): Promise<void> {
    return this.repository.record({
      ...input,
      operation: 'embedding',
      outputTokens: 0,
    });
  }

  summary(workspaceId: string, from?: Date, to?: Date): Promise<UsageSummary> {
    return this.repository.summary(workspaceId, from, to);
  }
}
