export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');

export interface EmbeddingResult {
  model: string;
  dimensions: number;
  vectors: number[][];
  usage?: { totalTokens: number };
}

export interface EmbeddingProvider {
  embed(input: string[]): Promise<EmbeddingResult>;
}
