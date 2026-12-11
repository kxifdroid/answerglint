# Buyer query prompt eval

Run from the repository root with Node 24 and an OpenAI API key with GPT-6 Luna access.

```sh
npm run eval -- --check
npm run eval -- --estimate
npm run eval
```

Set `OPENAI_API_KEY` for the last command. The first two commands make no API requests. Set `MAX_USD` to change the default $2 preflight limit. The estimator uses serialized UTF-8 bytes with fixed overhead, full output caps, the maximum number of eligible judge calls and up to two retries per call. This deliberately overestimates typical token usage. The runner checks remaining budget before each attempt and records API usage when available. Treat the estimate as a guardrail. Provider billing is authoritative. [Standard GPT-6 Luna rates](https://developers.openai.com/api/docs/models/gpt-6-luna).

A live run writes full Responses API payloads and attempt history to `results/<timestamp>.json` and updates `REPORT.md`. Raw files are local and ignored by Git. Invalid answers, refusals and failed requests stay in the dataset denominators. Only usable outputs are sent to the judge. Authentication errors stop the generation loop and produce a partial report.

## What changes

| Variant | Change |
|---|---|
| v1_baseline | Verbatim template from `planOpenAIQueryGeneration` in `src/lib/prompts/queryGeneration.ts`. The runner substitutes Company and Slots using the app's escaping and property order. |
| v2_structured | Appends explicit intent definitions and output instructions. The production Responses call already uses strict JSON Schema, so every variant retains exactly that schema. |
| v3_fewshot | Appends two worked examples to v2. All preceding instructions stay in the same order. |

All variants use the same four slots per fixture, 2,048 output tokens, temperature 0, reasoning off, and no web search. The cases represent the website-derived profiles the production prompt actually accepts. The URLs use the reserved `.example` domain and are fixture metadata. Neither generation nor judgment fetches those sites.

## Scoring

- **Valid and query count.** Match the app's object, array and slot count. Require usable strings of 4–500 characters. Report mean usable count and count-match rate.
- **Coverage.** Require a usable query in each expected intent slot. The deterministic check measures slot coverage, while the judge reviews intent semantics.
- **Duplicates and brand.** Normalize case, Unicode and punctuation. Compare exact strings and word-set Jaccard similarity at 0.8. Flag brand name or domain label as a normalized whole phrase. All four slots call for non-branded queries.
- **Relevance.** A separate fixed rubric scores each valid output from 1 to 5 with GPT-6 Luna. Two independent judge calls per variant on the same five cases measure exact repeat agreement. The report lists case IDs and scores, with a column for a human to score after reviewing the raw queries.
- **Outcome.** Compare counts passing all deterministic checks. Report the raw margin and relevance means. Rank the worst cases by deterministic failure first, then relevance, then case ID. A small descriptive lead does not establish a meaningful improvement.

The evaluator does not call the company extraction prompt or the tracked-answer workflow. Brand and competitor detection in the app use deterministic text matching.
