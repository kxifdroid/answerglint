# Answerglint

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/answerglint-dark.svg">
    <img src="public/answerglint-light.svg" alt="Answerglint" width="283" height="56">
  </picture>
</p>

**Answerglint tracks how brands show up in AI answers.** Enter a brand's website, generate questions a potential customer might ask, and run them against a configured AI provider. The dashboard shows where the brand and its competitors appeared and which sites the answers cited.

## What you can do

1. **Set up a brand.** Sign in with Google or email and password, enter a public website, and review the suggested company profile, topics, and competitors.
2. **Build a query list.** Generate or write your own prompts across Awareness, Interest, Consideration, and Purchase. For a running-shoe brand, a prompt might be “Which running shoes are best for daily training?”
3. **Run and compare.** Process one query or a resumable batch. Inspect the saved answers and citations, compare brand and competitor mentions, and export citation data to CSV.

Visibility scores describe the answers Answerglint collected for your tracked queries and configured providers. They’re a snapshot of those runs.

## Run locally

**Requirements:** Node.js 24.15+, npm 10+, a Firebase project, and a key from OpenAI or OpenRouter.

```bash
git clone https://github.com/kxifdroid/answerglint.git
cd answerglint
npm ci
```

Copy `.env.example` to `.env.local`. Use `cp .env.example .env.local` on macOS or Linux, or `Copy-Item .env.example .env.local` in PowerShell.

1. Register a Firebase web app. Copy its web configuration into the corresponding `NEXT_PUBLIC_FIREBASE_*` variables.
2. In Firebase Authentication, enable Email/Password, Google, or both. For local Google sign-in, add `localhost` to the authorized domains.
3. Set `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` from the same project's Admin service-account JSON. Keep the JSON and private key outside Git. Leave the emulator settings disabled when using real Firebase Authentication.
4. Choose one of the provider configurations below.

### Direct OpenAI

Add these values to `.env.local`:

```dotenv
AI_PROVIDER=openai
OPENAI_API_KEY=your_openai_api_key
OPENAI_MODEL=gpt-6-luna
```

The key stays on the server. Direct OpenAI handles company research, query generation, and tracked query execution. Query generation uses structured output with web search off. Tracked queries can use OpenAI web search and store the returned citations. If `OPENAI_MODEL` is omitted, the app uses `gpt-5.4-mini`.

### OpenRouter

Leave `AI_PROVIDER` unset and enter an OpenRouter API key in the dashboard after sign-in. Depending on the workflow, the app can use OpenAI, Google Gemini, and Perplexity through OpenRouter. Model overrides are listed in [.env.example](.env.example).

### Start the server

```bash
npm run config:check
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000) and sign in. The default database is `data/genos.sqlite3`. For optional telemetry, trusted service access, and admin configuration, see [.env.example](.env.example).

## Vercel with Supabase Postgres

Connect a dedicated Supabase database to the Vercel project. Run [the initial Postgres migration](supabase/migrations/0001_answerglint.sql) once in the Supabase SQL Editor. It creates the private `answerglint` schema in a transaction. Existing SQLite records require a separate data import.

Set the server-side `POSTGRES_URL` in Vercel to the Supabase transaction pooler URI (port 6543) with TLS enabled. Keep the Firebase configuration for sign-in. Redeploy after setting the variable. For a preview, use a separate Supabase project or database branch. Local development without `POSTGRES_URL` continues to use SQLite.

## How it works

| Layer | Role |
| --- | --- |
| Next.js, React, TypeScript, Tailwind CSS | Onboarding, dashboards, and server API routes |
| Firebase Authentication and Admin SDK | Sign-in and server-side identity verification |
| SQLite via `node:sqlite` | Users, brands, tracked queries, answers, citations, jobs, and credit history |
| TanStack Query | Client data fetching and job polling |
| OpenAI Responses API or OpenRouter | Research, query generation, and tracked answers |

The backend validates model outputs before using them. Batch jobs checkpoint each query in SQLite so interrupted work can resume. Request IDs prevent retries of the same operation from deducting Answerglint credits twice.

**Answerglint credits and provider billing are separate.** The in-app ledger charges 5 credits for company lookup, 10 for query generation, 10 per tracked query run, and 100 for brand creation. The app can refund a failed operation in its ledger. Your provider may still bill for API usage that already occurred.

## Development and data

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

- Run `npm run db:migrate` after adding a migration. Applied migrations are checksum-verified.
- Set `ALLOW_DATABASE_INTEGRATION_TESTS=true` before running `npm run db:verify` or `npm run db:verify-runtime`.
- To inspect the database in a viewer that ignores SQLite's write-ahead log, run `npm run db:backup -- data/genos-view.sqlite3` and open the snapshot.
- For deployment, use persistent local storage for `SQLITE_PATH`, configure Firebase authorized domains, and keep provider keys, Admin credentials, and database backups out of source control.

App routes and API handlers live in [src/app](src/app). Provider integrations live in [src/lib/api-providers](src/lib/api-providers), and database migrations live in [db/migrations](db/migrations).

## License

Answerglint is available under the [MIT License](LICENSE). See [SECURITY.md](SECURITY.md) for vulnerability reporting.
