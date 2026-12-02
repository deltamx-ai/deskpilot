import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { EmbeddingProvider, EmbeddingResult } from '../embedding.types.js';

const DIMENSIONS = 1536;

/**
 * Deterministic provider for development/tests. It is not a semantic model;
 * production should use the OpenAI adapter.
 */
@Injectable()
export class LocalEmbeddingProvider implements EmbeddingProvider {
  async embed(input: string[]): Promise<EmbeddingResult> {
    const vectors = input.map((text) => this.vectorFor(text));

    return {
      model: 'local-hash-1536',
      dimensions: DIMENSIONS,
      vectors,
      usage: {
        totalTokens: input.reduce(
          (total, text) => total + Math.ceil(text.length / 4),
          0,
        ),
      },
    };
  }

  private vectorFor(text: string): number[] {
    const digest = createHash('sha256').update(text).digest();
    const vector = Array.from({ length: DIMENSIONS }, (_, index) => {
      const byte = digest[index % digest.length] ?? 0;
      return (byte / 255) * 2 - 1;
    });
    const norm = Math.sqrt(
      vector.reduce((sum, value) => sum + value * value, 0),
    );

    return norm === 0 ? vector : vector.map((value) => value / norm);
  }
}
