import type { APIResponse } from './types';

// Neither SDK errors nor provider response bodies are safe for logs, job
// records or client responses. Some services echo part of the rejected key.
const failures = {
  PROVIDER_KEY_INVALID: {
    httpStatus: 400,
    error: 'The provider rejected your key. Check its permissions or replace an invalid or expired key in Manage API Key.',
  },
  PROVIDER_QUOTA_EXCEEDED: {
    httpStatus: 402,
    error: 'Your API provider account has insufficient credit or quota. Check its billing settings or use another key.',
  },
  PROVIDER_RATE_LIMITED: {
    httpStatus: 429,
    error: 'The API request limit was reached. Wait a minute and try again.',
  },
} as const;

type FailureCode = keyof typeof failures;

export function providerHttpStatus(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'status' in error && typeof error.status === 'number') {
    return error.status;
  }
}

export function safeProviderFailure(error: unknown): { error: string; errorCode?: FailureCode } {
  const status = providerHttpStatus(error);
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  let errorCode: FailureCode;
  if (status === 402 || code === 'insufficient_quota' || code === 'billing_hard_limit_reached') {
    errorCode = 'PROVIDER_QUOTA_EXCEEDED';
  } else if (status === 401 || status === 403 || code === 'invalid_api_key') {
    errorCode = 'PROVIDER_KEY_INVALID';
  } else if (status === 429) {
    errorCode = 'PROVIDER_RATE_LIMITED';
  } else {
    return { error: 'The AI request failed. Please try again.' };
  }
  return { errorCode, error: failures[errorCode].error };
}

export function providerFailureForCode(code?: string) {
  if (code && Object.hasOwn(failures, code)) return failures[code as FailureCode];
}

export function providerFailureForResults(results: APIResponse[]) {
  for (const result of results) {
    const failure = providerFailureForCode(result.errorCode);
    if (failure && result.errorCode) return { ...failure, code: result.errorCode };
  }
}
