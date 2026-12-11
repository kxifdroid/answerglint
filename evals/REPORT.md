# Answer Glint prompt eval

Offline verification for the buyer-query eval in [PR #10](https://github.com/kxifdroid/answerglint/pull/10). The fixture set contains 25 fictional website profiles. The three variants use the same strict JSON schema, with intent definitions and rules added in v2 and two examples added in v3.

| Check | Observed result |
|---|---|
| `npm run eval -- --check` | Passed. The baseline matched the production prompt, and checks on fixtures passed for valid output, intent-slot coverage, malformed JSON, duplicate queries, and brand leakage. |
| `npm run eval -- --estimate` | Passed. The plan contains 75 generation requests and up to 90 judge requests before retries. |
| `npm run eval` with `MAX_USD=0` | Aborted at preflight as expected and confirmed that no API calls were made. |

**Actual API spend: $0.** The runner estimated $1.01086 for a full GPT-6 Luna run using conservative token bounds, maximum output lengths, and all allowed retries. This is a planning estimate.

## Live model results

| Variant | Valid output | Intent coverage | Query count and duplicates | Brand leakage | Relevance |
|---|---|---|---|---|---|
| v1_baseline | Pending | Pending | Pending | Pending | Pending |
| v2_structured | Pending | Pending | Pending | Pending | Pending |
| v3_fewshot | Pending | Pending | Pending | Pending | Pending |

No GPT-6 Luna completions or judge calls were made during offline verification. The test provides no measured winner, worst cases, or judge agreement. A live run will update this file and write raw responses to `evals/results/`.

## Limitations

The offline checks validate parts of the runner. They provide no evidence of prompt quality. The planned live comparison uses 25 fictional profiles, a single model, and a model judge. The judge can share the generator’s biases, and repeated judgments measure consistency rather than agreement with a human.

## Resume bullet

- Built and verified a reproducible prompt eval with deterministic query checks, rubric-based relevance scoring, and a cost guard.
