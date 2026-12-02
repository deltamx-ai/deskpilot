import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EMBEDDING_PROVIDER,
  type EmbeddingProvider,
} from './embedding.types.js';
import { LocalEmbeddingProvider } from './providers/local-embedding.provider.js';
import { OpenAIEmbeddingProvider } from './providers/openai-embedding.provider.js';

@Module({
  providers: [
    LocalEmbeddingProvider,
    OpenAIEmbeddingProvider,
    {
      provide: EMBEDDING_PROVIDER,
      inject: [ConfigService, LocalEmbeddingProvider, OpenAIEmbeddingProvider],
      useFactory: (
        configService: ConfigService,
        local: LocalEmbeddingProvider,
        openai: OpenAIEmbeddingProvider,
      ): EmbeddingProvider => {
        const provider =
          configService.get<string>('EMBEDDING_PROVIDER') ?? 'openai';
        return provider === 'local' ? local : openai;
      },
    },
  ],
  exports: [EMBEDDING_PROVIDER],
})
export class EmbeddingModule {}
