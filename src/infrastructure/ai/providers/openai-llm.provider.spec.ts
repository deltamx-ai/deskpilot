import type { ConfigService } from '@nestjs/config';
import { OpenAiLlmProvider } from './openai-llm.provider.js';

function config(overrides: Record<string, string> = {}): ConfigService {
  return {
    get: (key: string) =>
      ({
        OPENAI_API_KEY: 'test-key',
        OPENAI_BASE_URL: 'https://openai.test/v1',
        OPENAI_LLM_MODEL: 'gpt-test',
        ...overrides,
      })[key],
  } as unknown as ConfigService;
}

describe('OpenAiLlmProvider contract', () => {
  it('sends every retrieved source and the question to the Responses API', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'resp_1',
        model: 'gpt-test',
        output_text: JSON.stringify({
          answer: 'Enterprise refunds require review.',
          sourceIds: ['chunk-1', 'not-a-retrieved-id'],
          answerStatus: 'ANSWERED',
        }),
        usage: { input_tokens: 42, output_tokens: 9 },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const provider = new OpenAiLlmProvider(config());
      const result = await provider.generate({
        systemInstructions: 'Answer only from sources.',
        question: 'Can enterprise customers request a refund?',
        context: [
          {
            sourceId: 'chunk-1',
            content: 'Enterprise refunds require review.',
          },
          { sourceId: 'chunk-2', content: 'Standard refunds take 30 days.' },
        ],
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, { body: string }];
      expect(url).toBe('https://openai.test/v1/responses');
      const body = JSON.parse(init.body) as { input: string };
      expect(body.input).toContain('chunk-1');
      expect(body.input).toContain('chunk-2');
      expect(body.input).toContain('Enterprise refunds require review.');
      expect(body.input).toContain('Standard refunds take 30 days.');
      expect(body.input).toContain(
        'Can enterprise customers request a refund?',
      );
      expect(body.input).toContain('<sources>');
      expect(body.input).toContain('<question>');

      // The provider must not pass through model-invented source IDs.
      expect(result.citedSourceIds).toEqual(['chunk-1']);
      expect(result.answerStatus).toBe('ANSWERED');
      expect(result.usage).toEqual({ inputTokens: 42, outputTokens: 9 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fails clearly without an API key', async () => {
    const provider = new OpenAiLlmProvider(config({ OPENAI_API_KEY: '' }));

    await expect(
      provider.generate({
        systemInstructions: 'x',
        question: 'x',
        context: [],
      }),
    ).rejects.toThrow(/OPENAI_API_KEY/);
  });
});
