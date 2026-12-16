import 'server-only';
import type { ApiProvider } from '@/lib/apiKeyFormat';

export function isOpenAIOnly(): boolean {
  return process.env.AI_PROVIDER?.trim() === 'openai';
}

export function configuredProvider(): ApiProvider {
  return isOpenAIOnly() ? 'openai' : 'openrouter';
}

export function getConfiguredOpenAIModel(): string {
  return process.env.OPENAI_MODEL?.trim() || 'gpt-5.4-mini';
}
