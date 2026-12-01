# `modules/brand`: the brand book

The brand book (Phase 21, #538 to #548): a person signs up, gives their goal and consent, takes four tests, answers a short interview with Xomoni's brand AI, and gets three analyses and an editable 20-section brand book, then asks the brand coach about it. This module holds its rules. Today it has its `domain/`, the seed's adapter in `infrastructure/` (#539), its content model for other modules in `server/` (#540), and the person's control of their brand data (#547): the consent's texts, the privacy policy's and the terms' sections, and *Your brand data* on /account, which downloads all of it as one JSON file and deletes all of it. The other layers grow with the tasks that need them: the routes (BB.4 to BB.6), and the pages (BB.4 to BB.9).

Its data is on Xomoni's server, each person reading only their own, and the super-admin reading everyone's through audited functions ([ADR-0050](../../../../../docs/adr/0050-brand-data-on-xomonis-server.md)). The brand AI is held to a private knowledge base and private prompts, kept only in the database ([ADR-0051](../../../../../docs/adr/0051-a-trained-domain-only-brand-ai.md)). The tests are non-clinical, public domain or Xomoni's own, for people 18 or over ([ADR-0052](../../../../../docs/adr/0052-non-clinical-psychometrics.md)). It uses nothing from X or the extension ([ADR-0004](../../../../../docs/adr/0004-x-data-stays-local.md)).

## Layers

| Layer | Files | Responsibility |
| --- | --- | --- |
| `domain/` | `text.ts` | Plain text counted in code points, as Postgres's `char_length` counts it, so a limit means the same on both sides; `plainText(max)` (not blank, kept exactly as written, never HTML); `issueLines`, a check's problems as `path: message`. |
| | `instrument.ts` | The instruments' contract, in zod: a Likert inventory (scale, dimensions, items with their dimension and `reverse`) or a questionnaire (`text`, `longtext`, `choice`, `multichoice`, `number`), strict, with their defaults filled in; the four tests and their kinds; `publicInstrument`, the test as a person taking it sees it, without its scoring key, as `brand_instrument(key)` returns it. |
| | `answers.ts` | Whether an answer fits its question, with the problem's code: the same rule as the database's trigger, `brand_check_answer`, whose hints are these codes. |
| | `scoring.ts` | The scoring engine: reverse keys, a dimension's mean scaled to 0–100 with one decimal, the archetypes' primary and secondary with a tie going to the dimension listed first, progress, and complete only when every item (a questionnaire's every required item) is answered. Whole-number arithmetic, so it agrees with the database's `brand_score_session` to the last decimal. |
| | `stages.ts` | The eight stages in order, the kinds of event, the stage each event moves to, the three the website reports itself, and `advanceStage`, which never goes back: the database's `brand_log_event` does the same. |
| | `book.ts` | The book's twenty sections in order, with their titles. |
| | `blocks.ts` | The content model: six kinds of block (`heading`, `paragraph`, `list`, `quote`, `pairs`, `swatches`), all plain text, with the contract's limits (40 blocks a section, 2,000 characters a text, 30 items a list); a section, and a whole book of the twenty sections in order. The database checks the same (`brand_valid_section`, `brand_valid_book`). |
| | `seed.ts` | The private content's shape: a knowledge-base note's and a prompt's frontmatter, the prompt keys (the analyses, the interview, the coach, the guardrail, and `book.<section>` for each section), and the checks on a seed as a whole. |
| | `consent.ts` | The consent (#547): its version, `BRAND_CONSENT_VERSION` (`brand-2026-12-01`), which `brand_start` keeps with the profile; its short points, `BRAND_CONSENT_POINTS` (18 or over, what is kept and where, the administrators' logged view, the AI processor, non-clinical, the controls); the privacy policy's section, `BRAND_PRIVACY_HREF` (`/privacy#brand-book`); and the AI processor they name, `BRAND_AI_PROCESSOR` (Z.ai, GLM, Singapore, its terms). For /brand/start's consent screen (#541) and the legal pages. A changed point is a new version. |
| | `my-data.ts` | The person's own brand data (#547): the confirming word, `delete`, exactly; the export's format and version, and its file's name, `xomoni-brand-data-YYYY-MM-DD.json` (the UTC day), read back from a `Content-Disposition` only in that shape; the download's limit, 5 in any 10 minutes; and what each refusal says. |
| `application/` | `my-data.ts` | The port, `BrandDataStore`, and the use cases: whether the account page shows the card (only with a brand profile, and not when it couldn't be read), the export (the limit first, then only an export of the known format, as indented JSON), and the deletion (only after the exact word). Nothing takes an id from a request: the store works on the caller. |
| `infrastructure/` | `seed.ts` | The seed's adapter: `readSeed` reads a seed directory's files (`instruments/<key>.json`, `kb/<slug>.md`, `prompts/<key>.md`, YAML frontmatter read with `yaml`), checks each against the domain's schemas and the names against the files, and reports every problem; `seedSql` writes it as one transaction of upserts by key or slug and version, in a stable order. No I/O. |
| | `supabase-brand-data.ts` | The store with the person's own session: their profile (Row Level Security), `brand_export_my_data()` and `brand_delete_my_data()`, which take no id. |
| `server/` | `content.ts` | `server-only`. The content model for other modules' servers (#540): the blocks and their limits, `parseSection`, the section keys and `plainText`, re-exported from `domain/`, so the brand AI gateway checks what the model writes against the same schema the book stores. |
| | `brand-data.ts` | `hasBrandData()` for /account, and `handleBrandExport`, the body of `GET /api/brand/export`: only from the site's own pages (403 otherwise), 401 signed out, 429 past the limit with `Retry-After`, 503 when the database failed, else the file as an attachment with `Cache-Control: no-store`. |
| | `export-limit.ts` | The download's sliding-window limit per person, in this server's memory, as billing's *Refresh* is. |
| | `actions.ts` | `deleteMyBrandData`, the Server Action: the session again (`requireViewer`), the typed word, then the database. |
| `client/` | `download.ts` | The download in the browser: asks the route with the session cookie, tells each refusal apart, and saves the file through an object URL. |
| `ui/` | `brand-data-card.tsx` | *Your brand data* on /account, only for someone with brand data: *Download my brand data*, and *Delete my brand data* behind a dialog that unlocks once `delete` is typed; each outcome said in the card. |
| | `legal-sections.tsx` | The privacy policy's section at `#brand-book` (what is kept and where, who can see it, the AI processor and its terms, non-clinical and 18+, how long, the controls), and the terms' clause (18+, written by an AI, non-clinical, the person's own responsibility), both "if you use the brand book". |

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

## Used by

- `/privacy` and `/terms` show `ui/legal-sections.tsx`, in force before the brand book opens, since they say "if you use the brand book".
- `/account` shows `ui/brand-data-card.tsx` to someone with a brand profile, which needs no flag: nobody has one before the brand book opens. `GET /api/brand/export` runs `server/brand-data.ts`.
- `domain/consent.ts` holds the consent's version and points for /brand/start's consent screen (#541).
- The brand book's other pages, routes and console section come with BB.4 to BB.9, behind the `BRAND_BOOK` flag.
- `tooling/brand-seed.mjs` runs `infrastructure/seed.ts`.
- [`modules/brand-ai`](../brand-ai/README.md), the brand AI gateway, checks every section and analysis against `server/content.ts`.

## Tests

Next to each file, in Node. `domain/`: each schema against the contract and against bad input (unknown fields, repeated keys, an item of a missing dimension, limits counted in characters, colours, sections missing or out of order), each answer problem, the scoring rules (reverse keys, scaling on 1–5 and 0–4, a half rounding up, ties for the primary and the secondary, exact means, incomplete and invalid answers), the stages never going back, and the prompt keys. `infrastructure/`: the synthetic seed read whole, every problem a seed can have, SQL quoting and the upserts' shape, and the same SQL whatever order the files come in. The scoring case in `scoring.test.ts` is the one `supabase/tests/database/brand_tests.test.sql` scores in the database, with the same numbers. The person's own data (#547): the domain's word, file name and messages; the use cases with a fake store; the adapter with a scripted Supabase client; the route's body for every answer (another site, signed out, another person named in the address, the limit, the database failing, the headers); the Server Action (signed out, no word or the wrong one, the database failing); the browser's download; and the card and the legal sections in happy-dom. Its browser scenarios: [`docs/scenarios/547-brand-privacy.md`](../../../../../docs/scenarios/547-brand-privacy.md), tagged `@task-547`. The tool: `tooling/brand-seed.test.mjs`. The database: `supabase/tests/database/brand_*.test.sql`, with `brand_privacy.test.sql` for the website's consent version and starting again after a deletion.
