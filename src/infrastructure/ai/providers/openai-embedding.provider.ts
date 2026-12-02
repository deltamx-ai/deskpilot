import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmbeddingProvider, EmbeddingResult } from '../embedding.types.js';

interface OpenAIEmbeddingResponse {
  data?: Array<{ embedding: number[] }>;
  model?: string;
  usage?: { total_tokens?: number };
}

@Injectable()
export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly dimensions: number;

  constructor(configService: ConfigService) {
    this.apiKey = configService.get<string>('OPENAI_API_KEY');
    this.baseUrl =
      configService.get<string>('OPENAI_BASE_URL') ??
      'https://api.openai.com/v1';
    this.model =
      configService.get<string>('EMBEDDING_MODEL') ?? 'text-embedding-3-small';
    this.dimensions = configService.get<number>('EMBEDDING_DIMENSIONS') ?? 1536;
  }

  async embed(input: string[]): Promise<EmbeddingResult> {
    if (!this.apiKey) {
      throw new Error(
        'OPENAI_API_KEY is required when EMBEDDING_PROVIDER=openai',
      );
    }

    const response = await fetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        input,
        dimensions: this.dimensions,
      }),
    });

    if (!response.ok) {
      throw new Error(`OpenAI embeddings failed with HTTP ${response.status}`);
    }

    const data = (await response.json()) as OpenAIEmbeddingResponse;
    const vectors = data.data?.map((item) => item.embedding);

    if (!vectors || vectors.length !== input.length) {
      throw new Error('OpenAI embeddings returned an unexpected payload');
    }

    return {
      model: data.model ?? this.model,
      dimensions: this.dimensions,
      vectors,
      usage: { totalTokens: data.usage?.total_tokens ?? 0 },
    };
  }
}
