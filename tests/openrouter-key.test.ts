import { describe, expect, it } from 'vitest';
import { isPlausibleApiKey } from '@/lib/apiKeyFormat';

describe('Local provider format checks', () => {
  const openAI = 'sk-proj-' + 'a'.repeat(40);
  const router = 'sk-or-v1-' + 'b'.repeat(40);

  it('accepts a plausible key only for the selected provider', () => {
    expect(isPlausibleApiKey('  ' + router + '  ', 'openrouter')).toBe(true);
    expect(isPlausibleApiKey(router, 'openai')).toBe(false);
    expect(isPlausibleApiKey(openAI, 'openai')).toBe(true);
    expect(isPlausibleApiKey(openAI, 'openrouter')).toBe(false);
  });

  it.each(['', 'sk-short', 'sk-admin-' + 'a'.repeat(40), 'sk-or-v1-key with spaces',
    openAI + '\nheader', router + '!', openAI + 'a'.repeat(512)])('rejects malformed inputs', (key) => {
    expect(isPlausibleApiKey(key, 'openai')).toBe(false);
    expect(isPlausibleApiKey(key, 'openrouter')).toBe(false);
  });
});
