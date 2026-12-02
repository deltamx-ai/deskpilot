import { Injectable } from '@nestjs/common';
import type {
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
} from '../llm.types.js';

@Injectable()
export class LocalLlmProvider implements LlmProvider {
  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    if (input.context.length === 0) {
      return {
        text: 'I do not have enough evidence to answer this question.',
        citedSourceIds: [],
        answerStatus: 'INSUFFICIENT_EVIDENCE',
        model: 'local-grounded-v1',
        usage: {
          inputTokens: Math.ceil(input.question.length / 4),
          outputTokens: 12,
        },
      };
    }

    const first = input.context[0]!;

    return {
      text: `Based on the provided knowledge: ${first.content}`,
      citedSourceIds: [first.sourceId],
      answerStatus: 'ANSWERED',
      model: 'local-grounded-v1',
      usage: {
        inputTokens: Math.ceil(
          (input.systemInstructions.length + input.question.length) / 4,
        ),
        outputTokens: Math.ceil(first.content.length / 4),
      },
    };
  }
}
