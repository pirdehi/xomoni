# `modules/brand`: the brand book

The brand book (Phase 21, #538 to #548): a person signs up, gives their goal and consent, takes four tests, answers a short interview with Xomoni's brand AI, and gets three analyses and an editable 20-section brand book, then asks the brand coach about it. This module holds its rules and its pages. It has its `domain/` and the seed's adapter (#539), its content model for other modules in `server/content.ts` (#540), and the start, the consent and the four tests in every layer (#541). The brand AI's gateway is `modules/brand-ai` (#540); the interview, the analyses, the book and the coach come with BB.5 to BB.9. The person's control of their own brand data is here too (#547): the privacy policy's and the terms' sections, and *Your brand data* on /account, which downloads all of it as one JSON file and deletes all of it. The read-only renderer of the book and the analyses is in `ui/blocks.tsx` (#545), for the super-admin's console now and My Brand Book later.

Its data is on Xomoni's server, each person reading only their own, and the super-admin reading everyone's through audited functions ([ADR-0050](../../../../../docs/adr/0050-brand-data-on-xomonis-server.md)). The brand AI is held to a private knowledge base and private prompts, kept only in the database ([ADR-0051](../../../../../docs/adr/0051-a-trained-domain-only-brand-ai.md)). The tests are non-clinical, public domain or Xomoni's own, for people 18 or over ([ADR-0052](../../../../../docs/adr/0052-non-clinical-psychometrics.md)). It uses nothing from X or the extension ([ADR-0004](../../../../../docs/adr/0004-x-data-stays-local.md)).

## Layers

| Layer | Files | Responsibility |
| --- | --- | --- |
| `domain/` | `text.ts` | Plain text counted in code points, as Postgres's `char_length` counts it, so a limit means the same on both sides; `plainText(max)` (not blank, kept exactly as written, never HTML); `issueLines`, a check's problems as `path: message`. |
| | `instrument.ts` | The instruments' contract, in zod: a Likert inventory (scale, dimensions, items with their dimension and `reverse`) or a questionnaire (`text`, `longtext`, `choice`, `multichoice`, `number`), strict, with their defaults filled in; the four tests and their kinds; `publicInstrument`, the test as a person taking it sees it, without its scoring key, as `brand_instrument(key)` returns it. |
| | `answers.ts` | Whether an answer fits its question, with the problem's code: the same rule as the database's trigger, `brand_check_answer`, whose hints are these codes. It checks against the whole definition or the test as a person sees it (#541). |
| | `scoring.ts` | The scoring engine: reverse keys, a dimension's mean scaled to 0–100 with one decimal, the archetypes' primary and secondary with a tie going to the dimension listed first, progress, and complete only when every item (a questionnaire's every required item) is answered. Whole-number arithmetic, so it agrees with the database's `brand_score_session` to the last decimal. |
| | `stages.ts` | The eight stages in order, the kinds of event, the stage each event moves to, the three the website reports itself, and `advanceStage`, which never goes back: the database's `brand_log_event` does the same. |
| | `book.ts` | The book's twenty sections in order, with their titles. |
| | `blocks.ts` | The content model: six kinds of block (`heading`, `paragraph`, `list`, `quote`, `pairs`, `swatches`), all plain text, with the contract's limits (40 blocks a section, 2,000 characters a text, 30 items a list); a section, and a whole book of the twenty sections in order. The database checks the same (`brand_valid_section`, `brand_valid_book`). |
| | `display.ts` | Stored content read for showing it (#545): lenient where `blocks.ts` is strict, so what any version of Xomoni stored still shows. `readBook` (a version's sections), `readDocument` (an analysis, whatever its shape: sections, blocks, or plain text), `readSection`, `readBlocks`, `readBlock`. A block or entry it can't read is left out and counted, never thrown; a colour is taken only as `#RRGGBB`; content it can't read at all is `unreadable`. |
| | `seed.ts` | The private content's shape: a knowledge-base note's and a prompt's frontmatter, the prompt keys (the analyses, the interview, the coach, the guardrail, and `book.<section>` for each section), and the checks on a seed as a whole. |
| | `start.ts` | The start page's rules (#541): the consent's version (`BRAND_CONSENT_VERSION`, recorded by `brand_start`), the goal (500 characters), the role (200), the career stages to choose from, the age and the consent ticked, each wrong field with its message (`readStart`), and whether a profile agreed to the current consent (`hasCurrentConsent`). |
| | `session.ts` | A test as a person takes it: the active tests (`brand_active_instruments`) and one session (`brand_test_session`) with the instrument without its scoring key, the answers and the database's scores, checked with zod before a page gets them. |
| | `answer-write.ts` | What the test page sends to save answers: a session's id and up to 100 answers, each a value or `null` to clear it, within the instruments' limits, strict, so a score can't ride along; `ANSWERS_API_PATH` and the 48 KB cap on a body. |
| | `history.ts` | The tests over time: one card per active test with its state, the take in progress, the latest finished take and every earlier one (`testCards`), the take before a result (`previousTake`), scores shown as whole numbers in a plain band, each dimension's change from the take before, and days in words. |
| | `problems.ts` | Why something didn't happen, in words a person can act on (`BRAND_PROBLEM_MESSAGES`), and `BrandError`, a store's failure with its problem and, for an answer, its item. |
| | `routes.ts` | The brand book's addresses: `/brand/start`, `/brand/tests`, a test and its results, and the privacy policy's section on the brand book. |
| | `privacy.ts` | The privacy texts' shared facts (#547): the privacy policy's brand book section id, `brand-book` (`BRAND_ROUTES.privacy` is built from it), and the AI processor the section, the consent and the terms name, `BRAND_AI_PROCESSOR` (Z.ai, GLM, Singapore, its terms). |
| | `my-data.ts` | The person's own brand data (#547): the confirming word, `delete`, exactly; the export's format and version, and its file's name, `xomoni-brand-data-YYYY-MM-DD.json` (the UTC day), read back from a `Content-Disposition` only in that shape; the download's limit, 5 in any 10 minutes; and what each refusal says. |
| `infrastructure/` | `seed.ts` | The seed's adapter: `readSeed` reads a seed directory's files (`instruments/<key>.json`, `kb/<slug>.md`, `prompts/<key>.md`, YAML frontmatter read with `yaml`), checks each against the domain's schemas and the names against the files, and reports every problem; `seedSql` writes it as one transaction of upserts by key or slug and version, in a stable order. No I/O. |
| | `supabase-brand-store.ts` | The brand store on Supabase, as the signed-in person (#541): the profile, sessions, results and answers from their tables (Row Level Security gives each person only their own), the rest through `brand_start`, `brand_active_instruments`, `brand_start_test`, `brand_test_session` and `brand_complete_test`. Answers are upserted into the person's session in progress and cleared by deleting them. The instruments' keys aren't readable directly, so the list of takes reads one session of each version taken. The database's codes and hints become problems (`problemOfDbError`). |
| | `supabase-brand-data.ts` | The store with the person's own session: their profile (Row Level Security), `brand_export_my_data()` and `brand_delete_my_data()`, which take no id. |
| `application/` | `ports.ts` | `BrandStore`, the person's brand data, and `RateLimiter`. |
| | `use-cases.ts` | Starting with consent, beginning or retaking a test (one of the four keys only), saving answers (the person's limit, then the write's shape, then the session, theirs and in progress, then each answer against its question, all or none), finishing a test once complete (a finished one counts as done), and reading the overview, a session and a result. Each returns its value or the problem; nothing here takes a score. |
| | `rate-limit.ts` | A sliding-window limiter per person, in memory, with the clock injected. |
| | `my-data.ts` | The port, `BrandDataStore`, and the use cases: whether the account page shows the card (only with a brand profile, and not when it couldn't be read), the export (the limit first, with `rate-limit.ts`'s limiter, then only an export of the known format, as indented JSON), and the deletion (only after the exact word). Nothing takes an id from a request: the store works on the caller. |
| `server/` | `flag.ts` | The `BRAND_BOOK` switch, the one place that reads it: `brandBookOn` (exactly `on`), `brandBookOnFor` (the end-to-end tests' cookie may turn it off only in a local test build), `brandBookActive` per request, and `brandBookGate`, the proxy's check, which answers every brand page with the site's 404 and a 404 status while it is off. |
| | `access.ts` | `requireBrandSession`, every brand page's and action's check: the 404 while off, then the session (to sign in and back, or to the code page first), and the store as the person. |
| | `pages.ts` | What each page reads: the start page, the tests' overview, a test and a result, each sending the person where they belong first (the start page before the current consent, a finished test to its result, an unfinished result to its test, another person's session to the not-found page). |
| | `actions.ts` | Server Actions: `startBrand`, `startTest` (a first take, the take in progress or a retake) and `finishTest`; and `deleteMyBrandData` (#547), outside the switch: the session again (`requireViewer`), the typed word, then the database. |
| | `answers-route.ts` | `POST /api/brand/answers`: the switch (404), the site's own pages only (403), 48 KB (413), a session (401), 120 writes a minute per person (429 with `Retry-After`), the write's shape (400), the session theirs (404) and in progress (409), each answer fitting (422). |
| | `brand-data.ts` | `hasBrandData()` for /account, and `handleBrandExport`, the body of `GET /api/brand/export`: only from the site's own pages (403 otherwise), 401 signed out, 429 past the limit with `Retry-After`, 503 when the database failed, else the file as an attachment with `Cache-Control: no-store`. |
| | `content.ts` | `server-only`. The content model for other modules' servers (#540): the blocks and their limits, `parseSection`, the section keys and `plainText`, re-exported from `domain/`, so the brand AI gateway checks what the model writes against the same schema the book stores. |
| `client/` | `answer-saver.ts` | Saving a test's answers from the browser: a Likert answer at once, a typed one after a pause, one request at a time with the latest value of each item, a failed save kept for *Try again* (and tried again by itself after a 429's wait), and what isn't saved sent with `keepalive` as the page closes or hides. |
| | `download.ts` | The download in the browser: asks the route with the session cookie, tells each refusal apart, and saves the file through an object URL. |
| `ui/` | `start-form.tsx` | `/brand/start`: the goal, role and career stage, the consent's summary with the privacy policy's link, and the age and consent boxes. |
| | `tests-overview.tsx` | `/brand/tests`: each test's state, date and progress, *Start*, *Continue*, *See results*, *Retake* and earlier results. |
| | `test-actions.tsx` | *Start* and *Retake*, which asks first and says the earlier result is kept. |
| | `test-runner.tsx` | A test in progress: ten statements a page (a questionnaire on one), opened where the person stopped, its progress, saving and *Try again*, and *Finish*. |
| | `questions.tsx` | One question: a Likert statement as a Fluent radio group, or a questionnaire's line, paragraph, option, options or number. |
| | `results.tsx` | A result: the archetypes' primary and secondary, each score as a whole number with its band and change, or a questionnaire's answers, and *Retake*. |
| | `brand-page.tsx`, `content.ts` | The pages' frame, loading and error states, the non-clinical note, and the words. |
| | `brand-data-card.tsx` | *Your brand data* on /account, only for someone with brand data: *Download my brand data*, and *Delete my brand data* behind a dialog that unlocks once `delete` is typed; each outcome said in the card. |
| | `legal-sections.tsx` | The privacy policy's section at `#brand-book` (what is kept and where, who can see it, the AI processor and its terms, non-clinical and 18+, how long, the controls), and the terms' clause (18+, written by an AI, non-clinical, the person's own responsibility), both "if you use the brand book". |
| | `blocks.tsx` | The read-only renderer (#545), for the super-admin's console now and My Brand Book later: `BrandBlocks`, `BrandSection` (its number and title as a heading of the level it is given, never deeper than h6), `BrandDocumentView`, `BrandBookView` and `BrandContentView` (each reads with `display.ts`, says how many parts it left out, and shows unreadable content as its stored JSON, as text). Every text is a React text node, never HTML, so Trusted Types is never asked; a colour's swatch carries its name and value in words. `bookSectionTitle` names a section by its key. |


## The database

`supabase/migrations/*_brand_book.sql` has 15 tables, all with Row Level Security (ADR-0050). A person writes directly only what they type: their goal, role and career stage, answers to a test in progress, interview and coach messages, and their book's title. Everything else goes through these functions, each `security definer`, callable by signed-in people only, at `aal2` with an authenticator app:

- **Starting and the journey:** `brand_start` (goal, role, career stage and the consent's version), `brand_record_event` (`signed_up`, `interview_done`, `book_exported`).
- **The tests:** `brand_active_instruments`, `brand_instrument(key)` (without the scoring key), `brand_start_test(key)` (consent first; resumes a test in progress), `brand_test_session(id)`, `brand_complete_test(id)` (scored in the database).
- **What the brand AI reads:** `brand_kb_search(query, tags, max_entries)`, `brand_prompt(key)`.
- **What the brand AI makes:** `brand_save_analysis`, `brand_log_ai_usage`, `brand_ai_calls_today`.
- **The book:** `brand_queue_book`, `brand_update_section_job`, `brand_finish_book`, `brand_save_book_version`, `brand_restore_book_version`.
- **The person's own data:** `brand_delete_my_data`, `brand_export_my_data`, called by `infrastructure/supabase-brand-data.ts` (#547).
- **The super-admin's view, each call audited in `admin_audit`:** `admin_brand_users`, `admin_brand_user`, `admin_brand_answers`, `admin_brand_funnel`.

## Seeding the private content

`tooling/brand-seed.mjs` reads a seed directory, checks it with this module's own code (bundled with esbuild), and prints the SQL or applies it with psql ([ADR-0051](../../../../../docs/adr/0051-a-trained-domain-only-brand-ai.md), [`supabase/README.md`](../../../../../supabase/README.md#seeding-the-brand-ais-content)). The real content lives in a private repository. The tests use a synthetic seed, `apps/web/test/fixtures/brand-seed/`: made-up instruments, notes and prompts, with all four tests and every prompt key.

## The switch

`BRAND_BOOK=on` in the server's environment shows the brand book; anything else, and every brand page and route answers the site's own 404 with a 404 status. The proxy checks it before the session (`src/proxy.ts`, `brandBookGate`), and every page, action and route checks it again (`requireBrandSession`, `brandBookActive`). Later brand tasks use the same helpers. The end-to-end build sets it on, with `XOMONI_E2E_BRAND_FLAG=1`, which lets a test turn it off for its own browser with the cookie `xomoni-e2e-brand-book=off`; a deployed site ignores that cookie.

## Saving answers, and its limit

Answers go through `POST /api/brand/answers`, not a Server Action, so a page can still send its last answers as it closes (`keepalive`), and so writes from one page are not queued behind other actions. Each person may write 120 times a minute (`ANSWER_WRITES_PER_MINUTE`), counted in each server instance's memory: a person answers a statement every two seconds or more, and the page sends one write per Likert answer and one per pause in typing, so the limit leaves room for quick clicking and a second tab while stopping a stuck page or a script. Every write counts, even one the route then refuses. Row Level Security and the answers' trigger stand behind it.

## Pages

| Address | What it is |
| --- | --- |
| `/brand/start` | The goal, role and career stage, the age and the consent, recorded with `BRAND_CONSENT_VERSION`. |
| `/brand/tests` | The four tests in the order `brand_active_instruments` gives. Before the current consent, the start page. |
| `/brand/tests/<session>` | A test in progress. Finished, its result; not the person's, the not-found page. |
| `/brand/tests/<session>/results` | A finished test's result, with the change since the take before. |

All need a session: signed out, a visitor goes to `/login` and comes back (the proxy, and `requireViewer`).

## Used by

- `src/app/brand/` and `src/app/api/brand/answers` (#541), and `src/proxy.ts` for the switch.
- `/privacy` and `/terms` show `ui/legal-sections.tsx`, in force before the brand book opens, since they say "if you use the brand book".
- `/account` shows `ui/brand-data-card.tsx` to someone with a brand profile, which needs no flag: nobody has one before the brand book opens. `GET /api/brand/export` runs `server/brand-data.ts`.
- /brand/start's consent and the privacy section share `domain/privacy.ts`: the section's anchor and the AI processor.
- `modules/admin/ui` (#545): the console's *Brand journey* draws each analysis and the book's current version with `ui/blocks.tsx`.
- `tooling/brand-seed.mjs` runs `infrastructure/seed.ts`.
- [`modules/brand-ai`](../brand-ai/README.md), the brand AI gateway, checks every section and analysis against `server/content.ts`.

## Tests

The start and the tests (#541): `domain/` (the start form, a session's and a result's shapes, the write's limits, the history and the changes, the problems, the addresses); `application/` (every use case's outcome on a scripted store, the limiter on a fake clock); `infrastructure/supabase-brand-store.test.ts` (every call on a scripted Supabase client, and each database error's problem); `server/` (the switch and the proxy's 404, the access check, each page's data and where it sends the person, each Server Action and the answers route for auth, bad, missing and oversized input, another person's session, the rate limit and success); `client/` (the saver's order, pause, retries and `keepalive`); `ui/` in happy-dom (each component's happy, empty, error and signed-out states). The scenarios: [`docs/scenarios/541-brand-start-and-tests.md`](../../../../../docs/scenarios/541-brand-start-and-tests.md), in `apps/web/e2e/brand-start-and-tests.spec.ts`, against the local stack with the synthetic seed's tests (`e2e/support/brand-journey.ts` writes them with the stack's service-role key). The shared test data is `apps/web/test/fakes/brand.ts`.

The person's own data (#547): the domain's word, file name and messages; the use cases with a fake store; the adapter with a scripted Supabase client; the route's body for every answer (another site, signed out, another person named in the address, the limit, the database failing, the headers); the Server Action (signed out, no word or the wrong one, the database failing); the browser's download; and the card and the legal sections in happy-dom. Its browser scenarios: [`docs/scenarios/547-brand-privacy.md`](../../../../../docs/scenarios/547-brand-privacy.md), tagged `@task-547`. The tool: `tooling/brand-seed.test.mjs`. The database: `supabase/tests/database/brand_*.test.sql`, with `brand_privacy.test.sql` for the website's consent version and starting again after a deletion.

The foundation, next to each file, in Node. `domain/`: each schema against the contract and against bad input (unknown fields, repeated keys, an item of a missing dimension, limits counted in characters, colours, sections missing or out of order), each answer problem, the scoring rules (reverse keys, scaling on 1–5 and 0–4, a half rounding up, ties for the primary and the secondary, exact means, incomplete and invalid answers), the stages never going back, and the prompt keys. `infrastructure/`: the synthetic seed read whole, every problem a seed can have, SQL quoting and the upserts' shape, and the same SQL whatever order the files come in. The scoring case in `scoring.test.ts` is the one `supabase/tests/database/brand_tests.test.sql` scores in the database, with the same numbers. The tool: `tooling/brand-seed.test.mjs`. The database: `supabase/tests/database/brand_*.test.sql`.

The console's view (#545): `domain/display.ts` against every shape a book or an analysis may come in, odd ones included; `ui/blocks.tsx` in happy-dom: each kind of block, a whole book in order, text that looks like HTML shown as text, long text, odd sections, empty and unreadable content, heading levels.
