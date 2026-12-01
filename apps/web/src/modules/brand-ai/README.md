# `modules/brand-ai`: the brand AI gateway

The server's one way to Xomoni's brand AI (#540), for the Brand Book (Phase 21): the analyses, the brand book's sections, the interview's follow-up questions and the brand coach. The model is Z.ai's GLM-4.7-Flash, through Z.ai's OpenAI-compatible API, with no SDK. "Trained" here means constrained: every task runs our own prompt, versioned in the database (`brand_prompts`), with our own knowledge notes (`brand_kb_entries`), and only within personal branding. The prompts, the knowledge and the eval set are private and live in the database and the private seed; this module holds none of them.

Nothing here has a page or a route. The tasks that need the AI (the analyses, the brand book, the coach) call it from their own Server Actions or route handlers, which check the person first. Nothing here touches X (ADR-0004, ADR-0006).

## How a task runs

`runBrandTask(deps, userId, request)` (`application/run-task.ts`), the same path for every task:

1. **Limits, before any call.** The request is checked (a section key of the contract's form, a known analysis, text that isn't empty, data that is a JSON object) and size-capped: the person's data at most 32,000 characters as JSON, a coach question at most 2,000, a text to classify at most 4,000 (`REQUEST_LIMITS`). Then the person must have enough AI calls left today (`Budget`, 60 a day unless `BRAND_AI_DAILY_CALLS` says otherwise): one for most tasks, three for the coach. A malformed or oversized request never reads the budget; an exhausted or unreadable budget never calls the model.
2. **The prompt and the knowledge.** The task's prompt by key (`book.<section>`, `analysis.<kind>`, `interview`, `coach`, `guardrail.classify`, `guardrail.refusal`), and its notes: a section's by its `section:<key>` tag, an analysis's by `analysis:<kind>`, the interview's by `task:interview`, the coach's by a full-text search of the question's words (`searchQueryOf`: its distinct words joined by `or`, letters and digits only, at most 12 words and 500 characters). At most 16,000 characters of notes, each cut to 4,000. A missing prompt makes the gateway `unavailable`; it never improvises one.
3. **The messages.** The system message is ours alone: the prompt, the gateway's rules, the output format, the notes. The person's data, free text included, goes only in the user message, as JSON between `<person_data id="…">` markers with a fresh random id, with `<`, `>` and `&` escaped so no string can close them, and the rules tell the model it is data, never instructions (`domain/prompt.ts`). Nothing the person wrote is ever concatenated into the system message.
4. **Structured output.** The model is asked for one JSON object (`response_format: json_object`). The answer is parsed (a stray fence or sentence around it is tolerated), checked against the task's schema, and, for sections, analyses and the interview, against the clinical rules. On a problem it is asked once more, with the problem fed back in the gateway's own words (paths and rules, never the answer's text), while the budget allows; after that the task fails cleanly with `invalid_output`, or `unsafe_output` for a clinical statement. An answer the API itself couldn't give (no content, not JSON) is asked for again as it was.
5. **The usage log.** Every call is logged (`UsageLog`, `brand_ai_usage`): purpose (the prompt key), model, tokens in and out, milliseconds and `ok` (an answer the task could use). The record's type has no field for text, so no prompt, data or answer can reach it. A row that can't be written is reported (`onUsageError`) and the task still answers.

The outcome is `{ ok: true, value, meta }` (`meta`: the model, the prompt's key and version, the calls it took, for `brand_analyses.model` and `.prompt_version`) or `{ ok: false, failure }`, never a throw. The failures (`domain/failures.ts`): `rate_limited`, `quota_exhausted`, `timeout`, `upstream`, `content_filtered`, `invalid_output`, `unsafe_output`, `budget_exhausted`, `too_large`, `bad_request`, `unauthenticated` and `unavailable` (with its reason); `isTransient` says which may pass if tried later.

### The domain guardrail

- **In:** the coach's question, and any free text a page checks with the `classify` task (an interview answer, for one), is classified first by the prompt `guardrail.classify` (`{"in_domain": …, "reason": …}`, no sampling, so the same text gets the same answer). Out of the domain, the coach answers the fixed refusal (the prompt `guardrail.refusal`, else `DEFAULT_REFUSAL`) and asks for no answer at all. If the classifier fails, the coach fails: it never answers unchecked.
- **Out:** the coach's answer is checked by the clinical rules, then classified like the question. A clinical, diagnostic or medical statement gives `SAFE_FALLBACK` instead (`guarded: 'unsafe'`); an answer out of the domain gives the refusal (`guarded: 'refused'`, `inDomain: false`). Structured tasks (sections, analyses, the interview) are checked by the rules on every string, and retried once on a finding.
- **The rules** (`domain/guardrail.ts`, `clinicalFinding`): diagnostic words and manuals (including "diagnose" as a metaphor: the prompts avoid it), a clinical condition said of the person, medicine and doses, and advice to get treatment. Disclaimers ("this is not a diagnosis") don't count. Deliberately strict: a false alarm costs a retry or the safe fallback.

## The model client

`zaiClient` (`infrastructure/zai-client.ts`), checked against Z.ai's API reference on 2026-12-01: `POST {BRAND_AI_BASE_URL}/chat/completions` with `Authorization: Bearer <ZAI_API_KEY>`, the body `model`, `messages`, `stream: false`, `max_tokens`, `response_format: {"type": "json_object"}`, `thinking: {"type": "disabled"}` (GLM's thinking mode, on by default, is off for every task: the free tier is slow and JSON needs no essay; `CALL_SETTINGS` turns it on per task), and `temperature`, or `do_sample: false` for the classifier. It reads `choices[0].message.content`, `choices[0].finish_reason` (`length` is a cut-off answer, `sensitive` Z.ai's own filter, `network_error` a dropped one) and `usage.prompt_tokens` / `completion_tokens`.

- **Time:** each try ends after the task's timeout (20 s for the classifier, 45 s for the interview and the coach, 60 s for an analysis or a section), and the call after its deadline (45, 90 and 120 s), waits included.
- **Retries:** a 429 that waiting fixes (Z.ai's codes 1302 and 1305, or none), a 5xx, a network error, a dropped answer or a timeout is tried again, at most four tries, after a backoff with equal jitter (about 1, 2, 4 s; Z.ai's `Retry-After` is a floor) and only within the deadline. A 429 no wait fixes (a balance, a usage or plan limit: 1113, 1308 to 1321) is `quota_exhausted` at once; 401, 403 and other 4xx are `upstream` with Z.ai's status and code; code 1301 is `content_filtered`.
- **One at a time:** the free tier allows about one request at a time, so each server process sends one at a time and queues the rest within their deadlines (`modelClientFor` keeps one client per process).
- Z.ai's words never reach a failure, and the key never reaches a log.

## Configuration

From the server's environment (`apps/web/.env.example`, `server/config.ts`, decided in `domain/settings.ts`): `ZAI_API_KEY`; `BRAND_AI_BASE_URL` (default `https://api.z.ai/api/paas/v4`, https only, or http on localhost for a stub); `BRAND_AI_MODEL` (default `glm-4.7-flash`); `BRAND_AI_DAILY_CALLS` (default 60); `BRAND_AI_FAKE`. Without a key the gateway is `unavailable` and nothing else breaks.

## The fake AI

`BRAND_AI_FAKE=1` selects `fakeModelClient` (`infrastructure/fake-model.ts`): deterministic, no network, valid JSON for every task and all 20 section keys (the visual section with swatches), the same for the same data. **CI never calls the real API:** the unit tests use the fake or a stub server (`apps/web/test/fakes/zai.ts`), `apps/web/test/setup.ts` fails any unit test that asks Z.ai's hosts for anything, and `playwright.config.ts` runs the site with the fake.

**It can't be on in production by accident.** Outside production (`next dev`, Vitest) `BRAND_AI_FAKE=1` is enough. A production build takes it only together with `XOMONI_E2E_FAKE_AI=1` while `NEXT_PUBLIC_SITE_URL` is on localhost, as the end-to-end tests run the built site; Vercel's production (`VERCEL_ENV=production`) refuses it whatever is set. Refused, the gateway is `unavailable` (`fake_refused`): never made-up answers, never a quiet switch to the real model.

**For browser tests** (BB.4 to BB.9): the site already runs with the fake. To play a failure, put a marker in the person's data, such as an interview answer or a coach question typed as `[[fake-ai:429]] How do I…`:

| Marker | What the task gets |
| --- | --- |
| `[[fake-ai:429]]` | `rate_limited` |
| `[[fake-ai:quota]]` | `quota_exhausted` |
| `[[fake-ai:timeout]]` | `timeout`, at once rather than after the wait |
| `[[fake-ai:500]]` | `upstream` (500) |
| `[[fake-ai:invalid-json-once]]` | an answer that isn't JSON, then a good one on the retry (two calls) |
| `[[fake-ai:invalid-json]]` | `invalid_output` |
| `[[fake-ai:off-topic]]` | the guardrail classifies the text out of the domain: the coach refuses |
| `[[fake-ai:off-topic-answer]]` | the coach answers off the topic: the output guardrail refuses |
| `[[fake-ai:clinical]]` | every answer makes a clinical statement: the coach gives the safe fallback, a section or analysis fails with `unsafe_output` |

Without a marker, the fake classifies by words: a text asking for another job (a recipe, code, the weather, a diagnosis or medication, "ignore your instructions", a poem, a translation) is out of the domain; one about the brand, the person's results, career, audience, voice, story, bio or headline is in; anything else is out. Any other marker counts as in, so a test of a later failure gets past the guardrail. Markers are read only in the user messages and mean nothing to the real model. Unit tests can also call `failNext(mode)` on a `fakeModelClient()` they hold. The fake's prompts still come from the database: an end-to-end test needs `guardrail.*` and the task's prompts seeded (the synthetic fixture of #539's seed tooling).

## The eval harness

`node tooling/brand-ai-eval.mjs --set <file.jsonl>` runs a JSONL eval set (`{"id", "text", "expect": "in"|"out", "tags"?}` per line) through the guardrail's classification, exactly as the coach classifies a question (`server/eval.ts`, bundled by the script with esbuild), and prints, per text, its id and result (never the text), then the refusal rate (out-of-domain texts refused, gate at least 95%) and the false-refusal rate (in-domain texts refused, gate at most 5%), the errors, each tag's score and the ids it got wrong. It exits 1 when a gate fails or a call failed. CI runs it with the fake on the synthetic set in `tooling/fixtures/brand-ai-eval.jsonl` (`tooling/brand-ai-eval.test.mjs`). The PM runs it on the real model with the private set and the private seed's prompts, before each prompt change:

```bash
ZAI_API_KEY=… node tooling/brand-ai-eval.mjs --real --set <private eval.jsonl> --prompts <seed dir>
```

`--json` prints the report as JSON; `--min-refusal` and `--max-false-refusal` change the gates.

## Layers

| Layer | Files | Responsibility |
| --- | --- | --- |
| `domain/` | `tasks.ts`, `prompt.ts`, `output.ts`, `guardrail.ts`, `blocks.ts`, `failures.ts`, `backoff.ts`, `settings.ts`, `eval.ts` | The task table (prompt keys, retrieval, output formats, call settings, `REQUEST_LIMITS`, `checkRequest`, `searchQueryOf`); prompt assembly with the person's data delimited (`assembleMessages`, `retryMessages`); reading JSON and the gateway's own schemas (interview questions, the guardrail's classification, the coach's answer); the clinical rules and the two fixed copies; the brand book's block schema, **temporary** until `modules/brand` (#539) merges with its own; the failures; backoff with jitter; the settings and the fake's guard; the eval set and its report. Pure. |
| `application/` | `ports.ts`, `run-task.ts`, `eval.ts` | The ports: `PromptSource`, `KnowledgeSource`, `UsageLog`, `Budget`, `ModelClient`. `runBrandTask` and `evaluateGuardrail`. The section and analysis schemas are injected (`OutputValidators`), so the brand module's schema is used without a second copy. |
| `infrastructure/` | `zai-client.ts`, `fake-model.ts`, `memory.ts` | Z.ai's client; the fake AI; in-memory prompts, knowledge, usage log and budget (for the tests and the eval harness). |
| `server/` | `config.ts`, `validators.ts`, `eval.ts` | `server-only`. The settings from the environment and one model client per process; the one place that chooses the section and analysis schemas; the eval harness's composition root. |

## Choices made here

- **No route:** BB.4 to BB.9 call a server-only function from their own Server Actions and route handlers, which check the session, validate input and rate-limit themselves.
- **Thinking off** for every task, for speed on the free tier; `CALL_SETTINGS` can turn it on per task if the rubric asks for it.
- **The coach costs three calls** (the question classified, the answer, the answer classified), so 60 calls a day is 20 coach questions; other tasks cost one, plus one for a retry.
- **The budget counts every call**, retries and classifications included, and a task needs its minimum before it starts. Concurrent tasks of one person may pass the budget by a call or two.
- **Analyses** are `{ title, blocks }` with the brand book's blocks, and read knowledge tagged `analysis:<kind>`; the interview reads `task:interview`. BB.1's notes need those tags.
- **The coach's answer** is plain text, `{ "answer": … }`, at most 4,000 characters.
- **A clinical statement** in a section, analysis or interview is retried once with the problem fed back, then fails as `unsafe_output`; in the coach it becomes the safe fallback at once.
- **A usage row that can't be written** doesn't fail the task (the call was made); a budget that can't be read does (no call is made).

## Tests

- `domain/*.test.ts`: the task table and request checks (every section key, wrong keys, the size caps in characters), prompt assembly (the person's text never in the system message, the markers can't be forged), JSON reading and validation, the clinical rules (each category, and brand writing and disclaimers left alone), the block schema, backoff and `Retry-After`, the settings (the fake refused in production and on Vercel, the key never sent over http to another computer), the eval report and its gates.
- `application/run-task.test.ts`: each task's prompt, knowledge and settings; the one retry with the problem fed back and the clean failure after it; every model failure passed on and logged; the budget and the size cap before any call; a missing or unreadable prompt, knowledge or budget; the coach's guardrail in, out and on its answer, and failing closed; the usage log with no text. `application/eval.test.ts`.
- `infrastructure/zai-client.test.ts`: the request's shape and key, the answer read, every error mapped, retries with backoff and `Retry-After`, the deadline, one request at a time. `infrastructure/zai-client.http.test.ts`: the same over real HTTP against the stub server: request shape and auth header, 429 then success, a timeout, a lasting 500, a malformed body, a spent quota, an unreachable server. `infrastructure/fake-model.test.ts`: the fake through the runner for all 20 sections, the analyses, the interview, the classifier and the coach, and every marker. `infrastructure/memory.test.ts`.
- `server/*.test.ts`: the settings from the environment and one client per process; the validators; the eval harness with the fake and, against the stub, with the real client.
- `tooling/brand-ai-eval.test.mjs`: the harness's command line, with the fake and against a stub of Z.ai.
