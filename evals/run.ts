// @ts-nocheck: standalone Node script, outside the Next.js application types.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const folder = new URL('./', import.meta.url);
const read = async name => (await readFile(new URL(name, folder), 'utf8')).replace(/\r\n/g, '\n').trimEnd();
const cases = JSON.parse(await read('dataset.json'));
const baseline = await read('prompts/v1_baseline.txt');
const rules = await read('prompts/v2_structured.txt');
const examples = await read('prompts/v3_fewshot.txt');
const rubric = await read('prompts/judge.txt');
const variants = ['v1_baseline', 'v2_structured', 'v3_fewshot'];
const model = 'gpt-6-luna';
const intents = ['Awareness', 'Interest', 'Consideration', 'Purchase'];
const estimateOnly = process.argv.includes('--estimate');
const checkOnly = process.argv.includes('--check');
const maxUsd = Number(process.env.MAX_USD ?? 2);
assert(Number.isFinite(maxUsd) && maxUsd >= 0, 'MAX_USD must be a nonnegative number');
const outputLimit = 2048; // matches the app
const judgeLimit = 256;
const attempts = 3;
const spotChecks = new Set(['ledgerfern', 'harborspoke', 'sway', 'komorebi', 'primesupply']);
const money = (input, output, cached = 0) =>
  ((input - cached) * 0.10 + cached * 0.01 + output * 0.50) / 1_000_000;
const usd = n => '$' + n.toFixed(5);
const safeJson = value => JSON.stringify(value).replace(/[<>]/g, c => c === '<' ? '\\u003c' : '\\u003e');
const tokens = value => Buffer.byteLength(JSON.stringify(value), 'utf8') + 256;

function plan(test) {
  const company = {
    companyName: test.brandName,
    shortDescription: test.description,
    productsAndServices: test.keywords,
  };
  const slots = test.keywords.flatMap((keyword, index) =>
    (test.keywords.length === 1 ? intents : intents.slice((index % 2) * 2, (index % 2) * 2 + 2))
      .map(category => ({ keyword, category })));
  const input = baseline
    .replace(/Company: .*$/m, () => 'Company: ' + safeJson(company))
    .replace(/Slots: .*$/m, () => 'Slots: ' + safeJson(slots));
  const schema = {
    type: 'object',
    properties: { queries: { type: 'array', items: { type: 'string' }, minItems: slots.length, maxItems: slots.length } },
    required: ['queries'],
    additionalProperties: false,
  };
  return { input, slots, schema };
}

function request(input, name, schema, max_output_tokens) {
  return {
    model, input, max_output_tokens, reasoning: { effort: 'none' }, temperature: 0,
    store: false, text: { format: { type: 'json_schema', strict: true, name, schema } },
  };
}

function judgeRequest(test, slots, queries) {
  const input = rubric + '\nData: ' + safeJson({
    site: { brand: test.brandName, url: test.url, category: test.category, description: test.description, notes: test.notes },
    candidates: slots.map((slot, i) => ({ ...slot, query: queries[i] })),
  });
  const schema = {
    type: 'object',
    properties: { score: { type: 'integer', minimum: 1, maximum: 5 }, reason: { type: 'string' } },
    required: ['score', 'reason'],
    additionalProperties: false,
  };
  return request(input, 'relevance', schema, judgeLimit);
}

const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function nearDuplicate(a, b) {
  const left = new Set(a.split(' '));
  const right = new Set(b.split(' '));
  const common = [...left].filter(word => right.has(word)).length;
  return a === b || common / new Set([...left, ...right]).size >= 0.8;
}

function parse(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i.exec(trimmed)?.[1] ?? trimmed);
  } catch {
    return null;
  }
}

function metrics(output, test, slots) {
  const value = parse(output);
  const queries = Array.isArray(value?.queries) ? value.queries : [];
  const usable = q => typeof q === 'string' && q.trim().length >= 4 && q.length <= 500 && Boolean(normalize(q));
  const count = queries.filter(usable).length;
  const valid = value !== null && Object.keys(value).length === 1 && queries.length === slots.length && count === slots.length;
  const normalized = queries.filter(usable).map(normalize);
  const duplicatePairs = normalized.reduce((sum, a, i) =>
    sum + normalized.slice(i + 1).filter(b => nearDuplicate(a, b)).length, 0);
  const brands = [normalize(test.brandName), normalize(test.url.split('/')[2].split('.')[0])];
  const leaks = normalized.filter(query => brands.some(brand => brand && (' ' + query + ' ').includes(' ' + brand + ' '))).length;
  return {
    valid, count, duplicatePairs, leaks,
    coverage: test.expectedIntents.every(intent => slots.some((slot, i) => slot.category === intent && usable(queries[i]))),
    unique: valid && duplicatePairs === 0,
    brandFree: valid && leaks === 0,
    queries,
  };
}

assert.equal(cases.length, 25);
assert.equal(new Set(cases.map(test => test.id)).size, cases.length);
const jobs = variants.flatMap((variant, version) => cases.map(test => {
  const { input, schema, slots } = plan(test);
  const prompt = [input, ...(version >= 1 ? [rules] : []), ...(version === 2 ? [examples] : [])].join('\n\n');
  return { variant, test, slots, body: request(prompt, 'buyer_queries', schema, outputLimit) };
}));

// Count bytes plus protocol headroom per request. Allow all retries, maximum
// output lengths, and extra room for JSON escaping in the judge's nested data.
const budget = jobs.reduce((total, job) => {
  const judgeBase = judgeRequest(job.test, job.slots, job.slots.map(() => ''));
  const judgeCalls = spotChecks.has(job.test.id) ? 2 : 1;
  total.input += attempts * (tokens(job.body) + judgeCalls * (tokens(judgeBase) + job.slots.length * 500 * 12));
  total.output += attempts * (outputLimit + judgeLimit * judgeCalls);
  return total;
}, { input: 0, output: 0 });
const estimate = money(budget.input, budget.output);
console.log(`Preflight: ${jobs.length} generation requests, ${jobs.length + spotChecks.size * variants.length} possible judge requests before retries.`);
console.log(`Conservative estimate with retries: ${budget.input} input and ${budget.output} output tokens, ${usd(estimate)} at standard rates.`);

if (checkOnly) {
  const appSource = await read('../src/lib/prompts/queryGeneration.ts');
  assert.equal(baseline, appSource.match(/prompt: \x60([\s\S]*?)\x60,\r?\n    responseFormat/)?.[1].replace(/\r/g, ''));
  for (const { test, slots } of jobs) {
    const good = JSON.stringify({ queries: slots.map(slot => 'Question about ' + slot.keyword + ' for ' + slot.category + '?') });
    const sample = metrics(good, test, slots);
    assert(sample.valid && sample.coverage);
    assert(!metrics('invalid JSON', test, slots).valid);
    assert(!metrics(JSON.stringify({ queries: slots.map(() => test.brandName + ' price?') }), test, slots).brandFree);
    assert(!metrics(JSON.stringify({ queries: slots.map(() => 'What is it?') }), test, slots).unique);
  }
  console.log('Offline checks passed. No API requests made.');
  process.exit(0);
}
if (estimateOnly) process.exit(0);
if (estimate > maxUsd) throw new Error(`Preflight estimate exceeds MAX_USD (${usd(maxUsd)}). No API calls made.`);
const key = process.env.OPENAI_API_KEY;
if (!key) throw new Error('Set OPENAI_API_KEY for a live run, or use --check / --estimate. No API calls made.');

let accounted = 0;
async function call(body) {
  const history = [];
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const reserve = money(tokens(body), body.max_output_tokens);
    if (accounted + reserve > maxUsd) {
      history.push({ error: 'Budget blocked request' });
      break;
    }
    let retry = false;
    try {
      const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(90_000),
      });
      const payload = await response.json();
      const usage = payload.usage;
      const billed = usage ? money(usage.input_tokens, usage.output_tokens, usage.input_tokens_details?.cached_tokens) : null;
      accounted += billed ?? reserve;
      history.push({ attempt, http: response.status, payload, usageCostUsd: billed });
      if (response.ok) {
        const text = payload.output?.flatMap(item => item.content ?? [])
          .filter(item => item.type === 'output_text').map(item => item.text).join('') ?? '';
        return { text, history };
      }
      retry = [408, 429].includes(response.status) || response.status >= 500;
    } catch (error) {
      accounted += reserve;
      history.push({ attempt, error: String(error) });
      retry = true;
    }
    if (!retry) break;
    if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, attempt * 1000));
  }
  return { text: '', history };
}

function judgeScore(text) {
  const value = parse(text);
  return Number.isInteger(value?.score) && value.score >= 1 && value.score <= 5 &&
    typeof value.reason === 'string' ? value.score : null;
}

const timestamp = new Date().toISOString().replaceAll(':', '-');
const outputPath = new URL('results/' + timestamp + '.json', folder);
const results = [];
await mkdir(new URL('results/', folder), { recursive: true });
for (const job of jobs) {
  const generated = await call(job.body);
  const checks = metrics(generated.text, job.test, job.slots);
  const judges = [];
  if (checks.valid) {
    const judgeBody = judgeRequest(job.test, job.slots, checks.queries);
    const count = spotChecks.has(job.test.id) ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const response = await call(judgeBody);
      judges.push({ ...response, score: judgeScore(response.text) });
    }
  }
  results.push({ variant: job.variant, id: job.test.id, slots: job.slots, generated, checks, judges });
  await writeFile(outputPath, JSON.stringify({ model, budget, estimate, accounted, results }, null, 2));
  console.log(job.variant, job.test.id, checks.valid ? 'valid' : 'invalid');
  if ([401, 403].includes(generated.history.at(-1)?.http)) break;
}

const mean = xs => xs.length ? xs.reduce((sum, value) => sum + value, 0) / xs.length : null;
const fmt = n => n === null ? '—' : n.toFixed(2);
const relevance = row => row.judges[0]?.score ?? null;
const clean = row => ['valid', 'coverage', 'unique', 'brandFree'].every(key => row.checks[key]);
const summaries = variants.map(variant => {
  const rows = results.filter(row => row.variant === variant);
  const scores = rows.map(relevance).filter(n => n !== null);
  const allPass = rows.filter(clean).length;
  return { variant, rows, allPass, score: mean(scores), judged: scores.length };
});
const lines = [
  '# Answer Glint prompt eval', '', `Run ${timestamp}. Model: ${model}. Temperature: 0. Reasoning: none. Web search off.`,
  `Dataset: ${cases.length} fictional site profiles. Raw data: [${timestamp}.json](results/${timestamp}.json).`, '',
  '| Variant | Attempted | Valid | Four slots covered | Count match | No near duplicates | Brand-free | All deterministic | Mean query count | Mean relevance (judged) |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
];
for (const { variant, rows, allPass, score, judged } of summaries) {
  const rate = count => rows.length ? fmt(count / rows.length * 100) + '%' : '—';
  const counts = ['valid', 'coverage', 'unique', 'brandFree'].map(key => rate(rows.filter(row => row.checks[key]).length));
  const countMatch = rate(rows.filter(row => row.checks.count === row.slots.length &&
    row.checks.queries.length === row.slots.length).length);
  lines.push(`| ${variant} | ${rows.length} | ${counts[0]} | ${counts[1]} | ${countMatch} | ${counts[2]} | ${counts[3]} | ${rate(allPass)} | ${fmt(mean(rows.map(row => row.checks.count)))} | ${fmt(score)} (${judged}) |`);
}

const complete = results.length === jobs.length && results.every(row =>
  row.generated.history.some(attempt => attempt.http === 200) &&
  (!row.checks.valid || row.judges.every(judge => judge.score !== null)));
const order = [...summaries].sort((a, b) => b.allPass - a.allPass);
const margin = order[0].allPass - order[1].allPass;
lines.push('', '## Outcome', '', complete
  ? margin > 0
    ? `${order[0].variant} led the deterministic checks by ${margin} cases over ${order[1].variant}. This is a descriptive result; the eval does not establish a reliable improvement.`
    : 'The variants tied on the count passing every deterministic check. This sample does not establish a meaningful difference.'
  : 'The run was incomplete or requests failed. No winner is reported.');

lines.push('', '## Three lowest-ranked cases per variant', '');
for (const { variant, rows } of summaries) {
  const worst = [...rows].sort((a, b) => Number(clean(a)) - Number(clean(b)) ||
    (relevance(a) ?? 0) - (relevance(b) ?? 0) || a.id.localeCompare(b.id)).slice(0, 3);
  for (const row of worst) {
    const { queries, ...checks } = row.checks;
    const failures = Object.entries(checks).filter(([, value]) => value === false).map(([key]) => key);
    const reason = parse(row.judges[0]?.text ?? '')?.reason ?? 'No usable judge score';
    lines.push(`- ${variant} / ${row.id} — ${failures.join(', ') || 'all deterministic checks passed'}. Relevance ${relevance(row) ?? '—'}. ${reason}`);
  }
}
lines.push('', '## Judge agreement and hand check', '',
  'Two separate calls use the same rubric and settings. Exact matches measure repeatability, not agreement with a human. Score the same outputs independently and compare against the first score. No human scores are assumed.', '',
  '| Case | Variant | First | Second | Human |', '|---|---|---:|---:|---:|');
const spotRows = results.filter(row => spotChecks.has(row.id));
for (const row of spotRows) {
  lines.push(`| ${row.id} | ${row.variant} | ${relevance(row) ?? '—'} | ${row.judges[1]?.score ?? '—'} | |`);
}
const paired = spotRows.filter(row => relevance(row) !== null && row.judges[1]?.score != null);
lines.push('', `Exact judge agreement: ${paired.filter(row => relevance(row) === row.judges[1].score).length}/${paired.length} usable pairs.`);
lines.push('', '## Limitations', '',
  'Intent coverage checks whether an assigned slot received a usable question. The judge assesses whether the wording actually expresses the intended stage. Normalization may miss aliases and paraphrases. The dataset uses 25 fictional profiles, a single model, and a model judge that can share the generator’s biases. Scores are descriptive and exclude missing judgments.',
  '', '## Cost', '', `Conservative preflight: ${usd(estimate)}. Accounted after requests: ${usd(accounted)}, including reservations for attempts without reported usage.`,
  '', '## Resume bullet', '',
  complete
    ? `- Benchmarked ${variants.length} GPT-6 Luna prompt variants across ${cases.length} site profiles using deterministic checks and a rubric-based judge with repeatability spot checks.`
    : '- Built a reproducible prompt evaluation with deterministic checks, rubric-based relevance scoring, and explicit reporting for failed requests.',
  '');
await writeFile(new URL('REPORT.md', folder), lines.join('\n'));
console.log(lines.join('\n'));
