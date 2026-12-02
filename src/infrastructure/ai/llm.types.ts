export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export interface LlmContextSource {
  sourceId: string;
  content: string;
}

export interface LlmGenerateInput {
  systemInstructions: string;
  question: string;
  context: LlmContextSource[];
}

export type LlmAnswerStatus =
  'ANSWERED' | 'INSUFFICIENT_EVIDENCE' | 'NEEDS_HUMAN_REVIEW';

export interface LlmGenerateResult {
  text: string;
  citedSourceIds: string[];
  answerStatus: LlmAnswerStatus;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
  providerRequestId?: string;
}

export interface LlmProvider {
  generate(input: LlmGenerateInput): Promise<LlmGenerateResult>;
}
