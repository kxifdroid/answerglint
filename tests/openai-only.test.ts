import { afterEach, expect, it, vi } from 'vitest';
import { ProviderManager } from '@/lib/api-providers/provider-manager';
import { planOpenAIQueryGeneration } from '@/lib/prompts/queryGeneration';

vi.mock('@/lib/rateLimit/rateLimit', () => ({
  consumeRateLimit: vi.fn(async () => ({ allowed: true })),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('uses the server key and the OpenAI Responses API in OpenAI-only mode', async () => {
  vi.stubEnv('AI_PROVIDER', 'openai');
  vi.stubEnv('OPENAI_API_KEY', 'test-openai-key');
  vi.stubEnv('OPENAI_MODEL', 'gpt-6-luna');
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    id: 'resp_test',
    object: 'response',
    model: 'gpt-6-luna',
    output: [{
      type: 'message',
      content: [{ type: 'output_text', text: 'Direct OpenAI response.', annotations: [] }],
    }],
  }));

  const manager = new ProviderManager('unused-openrouter-key');
  expect(manager.getAvailableProviders()).toEqual(['chatgptsearch']);
  const result = await manager.executeRequest({
    id: 'request',
    priority: 'medium',
    createdAt: new Date(),
    userId: 'test-user',
    prompt: 'Find sources for this brand.',
    providers: [],
    metadata: { cache: false },
  });

  expect(result.results[0].error).toBeUndefined();
  expect(result.results[0]).toMatchObject({
    providerId: 'chatgptsearch',
    status: 'success',
    data: { content: 'Direct OpenAI response.' },
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, options] = fetchMock.mock.calls[0];
  expect(String(url)).toBe('https://api.openai.com/v1/responses');
  expect(new Headers(options?.headers).get('authorization')).toBe('Bearer test-openai-key');
  expect(JSON.parse(String(options?.body))).toMatchObject({
    model: 'gpt-6-luna',
    input: 'Find sources for this brand.',
    tools: [{ type: 'web_search' }],
  });
});

it('does not fall back to OpenRouter when the OpenAI key is missing', () => {
  vi.stubEnv('AI_PROVIDER', 'openai');
  vi.stubEnv('OPENAI_API_KEY', '');
  expect(new ProviderManager('unused-openrouter-key').getAvailableProviders()).toEqual([]);
});

it('requests structured query output with a token cap and web search off', async () => {
  vi.stubEnv('AI_PROVIDER', 'openai');
  vi.stubEnv('OPENAI_API_KEY', 'test-openai-key');
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
    id: 'resp_test',
    object: 'response',
    model: 'gpt-5.4-mini',
    output: [{
      type: 'message',
      content: [{ type: 'output_text', text: '{"queries":["What is analytics?"]}', annotations: [] }],
    }],
  }));
  const { prompt, responseFormat } = planOpenAIQueryGeneration({
    companyName: 'Acme',
    shortDescription: 'Analytics software',
    productsAndServices: [],
    keywords: ['Analytics'],
  });
  const { results } = await new ProviderManager().executeRequest({
    id: 'request',
    priority: 'medium',
    createdAt: new Date(),
    userId: 'test-user',
    prompt,
    providers: ['chatgptsearch'],
    metadata: { cache: false, webSearch: false, maxTokens: 2_048, responseFormat },
  });
  expect(results[0].status).toBe('success');
  const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
  expect(body).toMatchObject({
    max_output_tokens: 2_048,
    reasoning: { effort: 'none' },
    text: { format: responseFormat },
  });
  expect(body).not.toHaveProperty('tools');
});

