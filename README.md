# WhiteSpace

A business gap finder built with Next.js, Supabase, and LangChain. Upload business documents, build an evidence-backed knowledge graph, discover open triangles, and get an AI report with source quotes and concrete validation steps.

## Run locally

Requires Node.js 22+.

```sh
npm ci
cp .env.example .env
# Add your Supabase public configuration to .env.
npm run db:setup
node --env-file=.env scripts/setup-db.mjs 20261210010000_user_ai_connections.sql
npm run dev
```

Open http://localhost:3000. The landing page is the login form. Sign up or sign in; accounts without a workspace must create one before uploading data. New workspaces start empty. Upload your own business data to run an analysis. Supabase email confirmation is enabled: confirm the email before signing in. Password login and email magic links are supported.

### Environment

| Variable                               | Purpose                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project URL                                                                                   |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public key; `NEXT_PUBLIC_SUPABASE_ANON_KEY` also works                                                 |
| `SUPABASE_ACCESS_TOKEN`                | Optional personal access token (`sbp_…`) for schema setup and live smoke tests                         |
| `SUPABASE_PROJECT_REF`                 | Optional; inferred from the project URL                                                                |
| `SUPABASE_SERVICE_ROLE_KEY`            | Server-only Supabase role for encrypted credential operations; `SUPABASE_SECRET_KEY` is also supported |
| `DATABASE_URL`                         | Alternative SQL setup credential                                                                       |

Business data access uses the signed-in user's session and row-level security. A server-only Supabase role is used exclusively for Vault credential operations after authentication. No operator OpenAI key is required or used. Never prefix private credentials with `NEXT_PUBLIC_`. `.env` is ignored by Git.

### Bring your own AI

The upload dialog requires the user's API key before analysis. OpenAI defaults to `gpt-6.1-sol`; the user may change the model name. The app never falls back to a server `OPENAI_API_KEY` or `OPENAI_MODEL`.

To use another provider, enable **Use an OpenAI-compatible provider**, enter its public HTTPS API base URL (usually ending in `/v1`), and provide the exact model ID. Custom providers use Chat Completions and must support tool calling and structured output. OpenAI uses Responses. Local/private endpoints and provider redirects are not supported.

Keys are encrypted with [Supabase Vault](https://supabase.com/docs/guides/database/vault), which manages the encryption key outside the database. `user_ai_connections` holds only owner-scoped provider metadata and an internal Vault reference. Browser roles can read their own metadata but cannot access Vault references, decrypt secrets, or call credential mutation/decryption RPCs. The authenticated server supplies the verified user ID to service-role-only RPCs. The key is never returned to the browser after saving, placed in reports, or included in application logs.

Users can save, replace, and remove their connection in **AI connection** or the upload dialog. Saved settings survive refresh and sign-out. Deleting a connection (or the user account) also deletes its Vault secret. Changing the provider base URL requires entering the key again, so an existing saved credential cannot silently be forwarded to a new destination. Both graph extraction and the reporting agent use this saved user connection. API usage is billed to the user's provider account.

### Supabase setup

`npm run db:setup` applies `supabase/migrations/20261210000000_whitespace.sql` using a personal access token or `DATABASE_URL`. Alternatively, paste that migration into the Supabase SQL editor. Apply this initial migration once. Then apply the incremental credential migration with `node --env-file=.env scripts/setup-db.mjs 20261210010000_user_ai_connections.sql` (or paste that SQL into the SQL editor).

The migration creates:

- `projects`, `analyses`, and `documents` with owner-scoped row-level security.
- `graph_nodes`, `graph_edges`, and `gaps`, with relational graph integrity and RLS.
- A private `business-data` Storage bucket, scoped to each user's ID.
- `save_analysis`, an atomic, security-invoker function that persists the graph and report together.
- Realtime updates for `analyses`.
- The incremental credential migration creates the private Vault-backed user connection table, server-only credential RPCs, and a deletion trigger that cleans up encrypted secrets.

In **Authentication → URL Configuration**, set the site URL to your app origin and allow `http://localhost:3000/auth/callback` for local development. Add your production `/auth/callback` URL before deploying. Email auth must be enabled.

## A good first analysis

Create a workspace, then upload your business documents. The app does not prefill workspaces with demo documents, graphs, or reports.

For useful results, combine complementary sources:

1. Customer interviews, sales notes, support requests, or account exports.
2. Product features, internal capabilities, or a service inventory.
3. Partner relationships, channels, and market needs.

Supports CSV with headers, JSON, Markdown, plain text, and text-based PDFs. Limits: six files, 5 MB per file, 60,000 extracted characters per analysis. Scanned PDFs require OCR beforehand. A CSV containing only numerical metrics will usually produce fewer useful entity relationships than named customers, needs, products, and capabilities.

## How it works

```mermaid
flowchart LR
  A[Private file upload] --> B[Parse and chunk]
  B --> C[LangChain LLMGraphTransformer]
  C --> D[Verify exact source quotes]
  D --> E[Supabase evidence graph]
  E --> F[Open triangles and Adamic–Adar ranking]
  F --> G[LangChain tool-using OpenAI agent]
  G --> H[Grounded opportunity report]
  H --> I[Graph explorer and Markdown export]
```

Graph extraction uses LangChain's experimental `LLMGraphTransformer` from the archived/deprecated `@langchain/community` package. The reporting agent uses current LangChain `createAgent`, with `inspect_candidate` and `read_source` tools. OpenAI calls use Responses; other compatible providers use Chat Completions. Both paths support structured output and tool use. Dependencies are locked in `package-lock.json`; `.npmrc` avoids unrelated optional peer integrations in the community package.

The algorithm treats observed relationships as undirected for discovery. For every A—B—C path with no observed A—C edge, it combines shared bridges and ranks by Adamic–Adar: rare shared neighbors contribute more than broad hubs. At most 40 candidates are retained, and the agent evaluates the top 24, selecting up to five useful hypotheses.

Every accepted graph edge has a verbatim source quote. Reports reject unknown triangle IDs and quotes absent from the cited document. A missing graph edge is **a hypothesis to investigate**, not evidence that a real-world business connection is absent. Evidence scores are AI judgments, not probabilities. No revenue or ROI projections are fabricated.

Analysis progress streams to the client and is persisted to Supabase. Completed reports survive refresh and appear in recent analyses. The graph supports entity inspection, pan/zoom, and highlighted opportunity paths. Original files and Markdown reports can be downloaded.

## Verification

```sh
npm run typecheck
npm test
npm run build
```

For the real integration smoke test, keep `npm run dev` running in another terminal:

```sh
npx playwright install chromium
node --env-file=.env --import tsx scripts/smoke.mts
```

Run `ONBOARDING_ONLY=1 node --env-file=.env --import tsx scripts/smoke.mts` to verify login, workspace onboarding, Vault encryption, masked persistence, credential rotation/deletion, and cross-account credential permissions without an AI call.

The full test reads `OPENAI_API_KEY` from the test process and enters it through the browser form, just like a user. This variable is test-only; the app does not read it. The full test uses OpenAI credits. It creates temporary confirmed Supabase users, signs in through the browser, uploads files, runs the full AI pipeline, verifies persisted graph/report rows and cross-account RLS/Storage isolation, then removes its temporary users and data. It requires `SUPABASE_ACCESS_TOKEN` for test-only user administration.

## Deploy

Deploy as a Node.js Next.js application (for example on Vercel). Set `NEXT_PUBLIC_SUPABASE_URL`, the Supabase public key, and the server-only `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`). Never expose the server role with a `NEXT_PUBLIC_` prefix. An operator AI key is not needed; every user saves their own key through the app’s encrypted credential flow. Configure Supabase's auth callback URL for the deployed origin. Build with `npm run build`, start with `npm start`.

The analysis route declares a 300-second maximum; the host must support that duration and streaming. Serverless request-body limits may be lower than the local file limits. Work currently runs inside the request: for larger datasets or production scale, move the analysis to a durable job worker. Closing the page can interrupt delivery; completed results remain available in recent analyses.
