import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LLM_PROVIDER, type LlmProvider } from './llm.types.js';
import { LocalLlmProvider } from './providers/local-llm.provider.js';
import { OpenAiLlmProvider } from './providers/openai-llm.provider.js';

@Module({
  providers: [
    LocalLlmProvider,
    OpenAiLlmProvider,
    {
      provide: LLM_PROVIDER,
      inject: [ConfigService, LocalLlmProvider, OpenAiLlmProvider],
      useFactory: (
        configService: ConfigService,
        local: LocalLlmProvider,
        openai: OpenAiLlmProvider,
      ): LlmProvider => {
        const provider = configService.get<string>('LLM_PROVIDER') ?? 'openai';
        return provider === 'local' ? local : openai;
      },
    },
  ],
  exports: [LLM_PROVIDER],
})
export class LlmModule {}
