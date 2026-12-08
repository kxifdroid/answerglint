import 'server-only';

export function isOpenAIOnly(): boolean {
  return process.env.AI_PROVIDER?.trim() === 'openai';
}

export function getConfiguredOpenAIKey(): string | undefined {
  return process.env.OPENAI_API_KEY?.trim() || undefined;
}

export function getConfiguredOpenAIModel(): string {
  return process.env.OPENAI_MODEL?.trim() || 'gpt-5.4-mini';
}
