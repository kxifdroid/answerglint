export const API_KEY_HEADER = 'x-answerglint-api-key';
export type ApiProvider = 'openai' | 'openrouter';

// A local typo check only. The provider authenticates the first requested operation.
export function isPlausibleApiKey(value: string, provider: ApiProvider): boolean {
  const key = value.trim();
  if (key.length > 512) return false;
  if (provider === 'openrouter') return /^sk-or-v1-[A-Za-z0-9_-]{16,}$/.test(key);
  if (!key.startsWith('sk-') || /^sk-(or|admin)-/.test(key)) return false;
  const token = key.slice(3).replace(/^(proj|svcacct)-/, '');
  return /^[A-Za-z0-9_-]{20,}$/.test(token);
}
