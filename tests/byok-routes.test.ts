import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { API_KEY_HEADER } from '@/lib/apiKeyFormat';
import { upsertAppUserFromFirebaseToken } from '@/lib/db/appUsers';
import { createBrandWithCreditsSql } from '@/lib/db/brands';
import { getUserCreditBalanceServer } from '@/lib/billing/serverCredits';
import { getReprocessingJob } from '@/lib/jobs/reprocessingJobs';
import { POST as companyInfo } from '@/app/api/get-company-info/route';
import { POST as generate } from '@/app/api/generate-queries/route';
import { POST as query } from '@/app/api/user-query/route';
import { GET as activeJob, POST as start } from '@/app/api/reprocessing-jobs/route';
import { GET as poll, POST as action } from '@/app/api/reprocessing-jobs/[jobId]/route';

const { schedule } = vi.hoisted(() => ({ schedule: vi.fn<(callback: () => Promise<void>) => void>() }));
vi.mock('next/server', async (original) => ({ ...await original<typeof import('next/server')>(), after: schedule }));
vi.mock('@/firebase/firebase-admin', () => ({
  auth: { verifyIdToken: async () => ({ uid: 'byok-user' }) },
}));
vi.mock('@/lib/domain-metadata', () => ({ getDomainMetadata: async () => null }));

const uid = 'byok-user';
const brandId = 'byok-brand';
const key = 'sk-proj-' + 'example'.repeat(5);
const routerKey = 'sk-or-v1-' + 'sample'.repeat(5);
const db = new DatabaseSync(':memory:');
const fetchMock = vi.fn<typeof fetch>();
const company = {
  companyName: 'Test', website: 'https://example.com', shortDescription: 'A test brand',
  productsAndServices: [], competitors: [], keywords: ['analytics'],
};
const queryBody = { query: 'What are the best analytics tools?', clientRequestId: 'query-1' };
const serviceSecret = 'test-only-'.repeat(4);

beforeAll(async () => {
  db.exec(readFileSync('db/migrations/0001_initial_sqlite_schema.sql', 'utf8'));
  globalThis.__genosSQLiteState = { database: db, lockTail: Promise.resolve() };
  vi.stubEnv('POSTGRES_URL', '');
  await upsertAppUserFromFirebaseToken({
    uid, email: 'byok@example.test', name: 'Test user',
  } as unknown as Parameters<typeof upsertAppUserFromFirebaseToken>[0]);
  await createBrandWithCreditsSql({
    firebaseUid: uid, brandId,
    brandData: {
      ...company, domain: 'example.com', setupComplete: true, currentStep: 3,
      queries: ['How to compare analytics tools?', 'What do these tools cost?'].map(
        query => ({ query, keyword: 'analytics', category: 'Awareness', selected: true }),
      ),
    },
  });
});

beforeEach(() => {
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('AI_PROVIDER', 'openai');
  vi.stubEnv('OPENAI_API_KEY', 'sk-proj-' + 'unused'.repeat(5));
  vi.stubEnv('OPENROUTER_API_KEY', 'sk-or-v1-' + 'unused'.repeat(5));
  vi.stubEnv('SERVICE_API_SECRET', serviceSecret);
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
afterAll(() => {
  vi.unstubAllEnvs();
  delete globalThis.__genosSQLiteState;
  db.close();
});

function request(body?: object, apiKey?: string, origin = 'https://example.test') {
  return new NextRequest(`${origin}/api?brandId=${brandId}`, {
    headers: { authorization: 'Bearer example', ...(apiKey && { [API_KEY_HEADER]: apiKey }) },
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
  });
}

it.each(['openai', 'openrouter'])('blocks direct %s calls before billing, including service callers', async mode => {
  vi.stubEnv('AI_PROVIDER', mode);
  for (const invalid of [undefined, 'invalid', mode === 'openai' ? routerKey : key]) {
    const serviceRequest = request(queryBody, invalid);
    serviceRequest.headers.set('authorization', `Bearer ${serviceSecret}`);
    serviceRequest.headers.set('x-service-user-id', uid);
    serviceRequest.headers.set('x-service-billing-mode', 'skip');
    const responses = await Promise.all([
      companyInfo(request({ domain: 'example.com', clientRequestId: 'lookup' }, invalid)),
      generate(request({ company, clientRequestId: 'generate' }, invalid)),
      query(request(queryBody, invalid)), query(serviceRequest), start(request({ brandId }, invalid)),
      action(request({ action: 'resume' }, invalid), { params: Promise.resolve({ jobId: crypto.randomUUID() }) }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'API_KEY_REQUIRED' });
    }
  }
  expect(fetchMock).not.toHaveBeenCalled();
  expect(schedule).not.toHaveBeenCalled();
  expect(await getUserCreditBalanceServer(uid)).toBe(900);
});

it('rejects plaintext provider requests', async () => {
  const response = await query(request(queryBody, key, 'http://example.test'));
  expect(await response.json()).toMatchObject({ code: 'HTTPS_REQUIRED' });
  expect(fetchMock).not.toHaveBeenCalled();
});

it('refunds failed setup and analysis and never echoes SDK errors or credentials', async () => {
  const logs = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  fetchMock.mockImplementation(async () => Response.json({
    error: { message: 'Rejected ' + key, code: 'invalid_api_key' },
  }, { status: 401 }));
  for (const response of [
    await companyInfo(request({ domain: 'example.com', clientRequestId: 'lookup' }, key)),
    await generate(request({ company, clientRequestId: 'generate' }, key)),
    await query(request(queryBody, key)),
  ]) {
    const body = await response.json();
    expect(body).toMatchObject({ code: 'PROVIDER_KEY_INVALID', refundApplied: true });
    expect(JSON.stringify(body)).not.toContain(key);
  }
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(logs.mock.calls)).not.toContain(key);
  logs.mockRestore();
  expect(await getUserCreditBalanceServer(uid)).toBe(900);
});

it('separates quota and throttling without retries and ignores server credentials', async () => {
  for (const code of ['insufficient_quota', 'rate_limit_exceeded']) {
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code } }, { status: 429 }));
    const response = await query(request({ ...queryBody, clientRequestId: code }, key));
    expect(await response.json()).toMatchObject({
      code: code === 'insufficient_quota' ? 'PROVIDER_QUOTA_EXCEEDED' : 'PROVIDER_RATE_LIMITED',
    });
  }
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(await getUserCreditBalanceServer(uid)).toBe(900);
});

it('can cancel a paused batch without the credential or a running worker', async () => {
  const initial = await start(request({ brandId }, key));
  const { job } = await initial.json();
  schedule.mockClear();
  const result = await action(request({ action: 'cancel' }), { params: Promise.resolve({ jobId: job.id }) });
  expect(await result.json()).toMatchObject({ job: { status: 'cancelled' } });
  expect(schedule).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('only starts or resumes a batch on explicit POST, stops on quota failure, and never stores the key', async () => {
  vi.stubEnv('AI_PROVIDER', 'openrouter');
  const initial = await start(request({ brandId }, routerKey));
  const { job } = await initial.json();
  const context = { params: Promise.resolve({ jobId: job.id }) };
  // Simulate a serverless worker being interrupted before the runner started.
  schedule.mockClear();
  expect(await (await activeJob(request())).json()).toMatchObject({ needsResume: true });
  expect(await (await poll(request(), context)).json()).toMatchObject({ needsResume: true });
  expect(schedule).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();

  const replacement = routerKey + 'replacement';
  fetchMock.mockImplementation(async () => Response.json({
    error: { message: 'Insufficient credit for ' + replacement },
  }, { status: 402 }));
  const resume = await action(request({ action: 'resume' }, replacement), context);
  expect(resume.status).toBe(200);
  expect(schedule).toHaveBeenCalledTimes(1);
  await schedule.mock.calls[0][0]();
  expect(fetchMock).toHaveBeenCalledTimes(3); // three routed models for just the first query
  for (const [url, options] of fetchMock.mock.calls) {
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(new Headers(options?.headers).get('authorization')).toBe(`Bearer ${replacement}`);
    expect(options).toMatchObject({ cache: 'no-store', redirect: 'error' });
  }
  const failed = await getReprocessingJob(job.id);
  expect(failed).toMatchObject({ status: 'failed', attemptedCount: 1 });
  expect(failed?.errors[0].message).toContain('quota');
  expect(await getUserCreditBalanceServer(uid)).toBe(900);
  for (const table of ['credit_ledger', 'query_execution_requests', 'reprocessing_jobs',
    'reprocessing_job_items', 'provider_response_cache', 'provider_results']) {
    const rows = JSON.stringify(db.prepare('select * from ' + table).all());
    expect(rows).not.toContain(key);
    expect(rows).not.toContain(routerKey);
  }
});

it('blocks a credential echoed in an otherwise successful response before cache and replay writes', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({
    id: 'resp_test', object: 'response', model: 'test',
    output: [{ type: 'message', content: [{ type: 'output_text', text: key, annotations: [] }] }],
  }));
  const response = await query(request({ ...queryBody, clientRequestId: 'echo' }, key));
  expect(response.status).toBe(502);
  expect(await response.text()).not.toContain(key);
  expect(JSON.stringify(db.prepare('select * from provider_response_cache').all())).not.toContain(key);
  expect(JSON.stringify(db.prepare('select * from query_execution_requests').all())).not.toContain(key);
});

it('uses the supplied key for successful service requests and excludes it from replay and cache records', async () => {
  vi.stubEnv('VERCEL', '1');
  const service = request({ clientRequestId: 'service', query: 'How do I merge two PDFs?' }, key, 'http://internal.test');
  service.headers.set('x-forwarded-proto', 'https');
  service.headers.set('authorization', `Bearer ${serviceSecret}`);
  service.headers.set('x-service-user-id', uid);
  service.headers.set('x-service-billing-mode', 'skip');
  fetchMock.mockResolvedValueOnce(Response.json({
    id: 'resp_test', object: 'response', model: 'test',
    output: [{ type: 'message', content: [{ type: 'output_text', text: 'Use a PDF editor.', annotations: [] }] }],
  }));
  const response = await query(service);
  expect(response.status).toBe(200);
  expect(await response.text()).not.toContain(key);
  expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('authorization')).toBe(`Bearer ${key}`);
  for (const table of ['query_execution_requests', 'provider_response_cache']) {
    const rows = db.prepare('select * from ' + table).all();
    expect(JSON.stringify(rows)).toContain('Use a PDF editor.');
    expect(JSON.stringify(rows)).not.toContain(key);
  }
});
