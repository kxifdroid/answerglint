import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { API_KEY_HEADER, isPlausibleApiKey } from '@/lib/apiKeyFormat';
import { configuredProvider } from '@/lib/ai-provider-config';

// Keep provider credentials separate from the user's identity. Only handlers
// that explicitly start AI work should read this header.
export function requireProviderKey(request: NextRequest): { apiKey: string } | { failure: NextResponse } {
  const { hostname, protocol } = request.nextUrl;
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
    && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(request.headers.get('host') ?? hostname);
  // Vercel terminates TLS and sets x-forwarded-proto at its edge.
  const isHttps = protocol === 'https:' ||
    (process.env.VERCEL === '1' && request.headers.get('x-forwarded-proto') === 'https');
  if (!isHttps && !isLocal) {
    return { failure: NextResponse.json(
      { success: false, error: 'Use HTTPS to send your API key.', code: 'HTTPS_REQUIRED' },
      { status: 400 },
    ) };
  }

  const apiKey = request.headers.get(API_KEY_HEADER)?.trim() ?? '';
  const provider = configuredProvider();
  if (!isPlausibleApiKey(apiKey, provider)) {
    const name = provider === 'openai' ? 'OpenAI' : 'OpenRouter';
    return { failure: NextResponse.json(
      { success: false, error: `Enter a valid ${name} API key to continue.`, code: 'API_KEY_REQUIRED' },
      { status: 400 },
    ) };
  }
  return { apiKey };
}
