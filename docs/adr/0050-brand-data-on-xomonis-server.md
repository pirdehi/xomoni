# ADR-0050: Brand data on Xomoni's server, and the super-admin's audited view of it

- Status: Accepted
- Date: 2026-12-01
- Amended: 2026-12-01, the console's own users list carries each account's stage and logs each look (#545)

## Context

The brand book (Phase 21, #538 to #548) takes a person from sign-up to a 20-section brand book of their own. On the way they answer four tests, an interview with the brand AI and a few questions about their goal and role, and Xomoni makes test results, three analyses and the book from those answers. Later they edit the book, keep versions of it and ask the brand coach about it.

None of this fits the rules Xomoni has kept so far:

- **X data stays in the browser** ([ADR-0004](0004-x-data-stays-local.md)). The brand book isn't X data: it uses only what the person types on xomoni.com. It doesn't read X or LinkedIn, and needs nothing from the extension.
- **The analyses and the book are made by an AI on the server** ([ADR-0051](0051-a-trained-domain-only-brand-ai.md)). So the answers must be on the server too, and so must what is made from them, to show it again, edit it and keep its history.
- **The maintainer supports people and checks the quality of what is made.** The super-admin console ([ADR-0048](0048-a-private-product-document-for-super-admins.md), #516) shows accounts, browsers and jobs. It needs to show each person's brand journey too: where they are, what they answered, what was made, and what they did.
- **The website holds no service-role key** (`SECURITY.md`). Everything runs as the signed-in person, and the database decides who reads which row.

## Decision

1. **The brand book's data is kept on Xomoni's server**, in Supabase Postgres, in one migration (`supabase/migrations/*_brand_book.sql`) with 15 tables:

   | Table | What it holds |
   | --- | --- |
   | `brand_instruments` | The tests' definitions, one row per version (private content, [ADR-0051](0051-a-trained-domain-only-brand-ai.md)) |
   | `brand_kb_entries` | The brand AI's knowledge base, one row per version of a note (private) |
   | `brand_prompts` | The brand AI's prompts, one row per version (private) |
   | `brand_profiles` | One row per person who started: goal, role, career stage, stage, consent and its version |
   | `brand_test_sessions` | Each test taken: one session per take, so a retake keeps the history |
   | `brand_test_answers` | One answer per question of a session |
   | `brand_test_results` | A finished test's scores |
   | `brand_interview_turns` | The interview with the brand AI |
   | `brand_analyses` | The archetype, personality and professional analyses, every one kept |
   | `brand_books` | A person's brand book: its title and the version shown |
   | `brand_book_versions` | Every version of a book: generated, edited or restored |
   | `brand_book_sections_jobs` | One job per section while a book is generated, with the section once done |
   | `brand_coach_messages` | The brand coach's conversation, with the guardrail's answer |
   | `brand_events` | The journey's timeline |
   | `brand_ai_usage` | One row per call to the brand AI: what for, which model, tokens, time, whether it worked. Never the prompt or the answer |

   ADR-0004 is unchanged: no X content, no LinkedIn data and nothing from the extension goes into these tables. Deleting the account deletes all of it (`on delete cascade`).
2. **Each person reads their own rows, and no one else's.** Row Level Security is on for every table. Each person's table has a policy for its owner, through the session or the book where the row has no user id. `anon` has no access. The instruments, the knowledge base and the prompts have no policy at all: nobody reads them through the Data API.
3. **A person writes directly only what they type.** The grants are by name and column by column (#149):
   - their goal, role and career stage (`update` on those three columns of `brand_profiles`);
   - their answers to a test still in progress (`insert`, `update` and `delete` on `brand_test_answers`). A trigger, `brand_check_answer`, checks each answer against its question: a whole point of the scale, text within its length, one of the options, or a number. It also stamps the database's time and keeps an answer with its session and question;
   - their interview and coach messages (`insert` of `role`, `content` and, for the coach, `in_domain`);
   - their book's title (`insert` and `update` of `title` on `brand_books`).

   Nobody sets an owner, a time, a stage or a consent directly.
4. **Everything Xomoni makes, every history and every counter goes through a function.** Each is `security definer` with an empty `search_path`, callable by signed-in people only. Each checks the caller, the shape and the limits, and records the event and the stage in the same transaction:
   - starting, with consent: `brand_start`;
   - the events the website reports itself: `brand_record_event`;
   - the tests: `brand_start_test` (which needs the consent first, and resumes a test in progress), `brand_complete_test` (only once every question is answered; scored in the database, `brand_score_session`) and `brand_test_session`, to read one back;
   - the analyses: `brand_save_analysis`;
   - the AI usage log: `brand_log_ai_usage` and `brand_ai_calls_today`;
   - the book: `brand_queue_book`, `brand_update_section_job`, `brand_finish_book`, `brand_save_book_version` and `brand_restore_book_version`. A version is checked whole: the twenty sections in order, each in the blocks' shape and within their limits.

   Nobody changes or deletes these rows through the Data API. This is why:
   - the history is append-only: every analysis and every version of a book is kept;
   - the event and the stage are written with the work they record, or not at all;
   - a person can't lower their daily count of AI calls by deleting rows;
   - the scoring key never leaves the database ([ADR-0052](0052-non-clinical-psychometrics.md)).

   **The limit of this.** A function called with the person's own session can't tell the website's server from the person's own browser. So a person can write what those functions accept, but only into their own rows, and only in the shape and within the limits the functions check. They can't reach anyone else's rows, raise their own AI budget, change history, or make the brand AI run without the website. To also prove that a row came from the website's server would need a key only the server holds. That is deferred until it is needed.
5. **The stage moves only forward, through events.** `brand_profiles.stage` is one of eight stages, in order: `signed_up`, `started`, `testing`, `tested`, `interviewed`, `analysed`, `book_ready`, `book_edited`. A person without a profile is at `signed_up`.
   - `brand_log_event` records each event in `brand_events` and moves the stage to the event's stage when it is further on, never back. So a retake doesn't undo `tested`. Nobody can call it directly.
   - Most events are recorded by the function that does their work, where the work proves it happened: starting, a test started or completed, all four tests done, an analysis saved, all three done, a book queued, ready, edited or restored.
   - The website reports three itself through `brand_record_event`: `signed_up`, `interview_done` and `book_exported`.
   - The lists live in the database and in `modules/brand/domain/stages.ts`, and tests on both sides pin them to the same values.
6. **The super-admin sees everyone's brand data through four functions, and each view is audited.**
   - `admin_brand_users`: every account with its stage and its last brand activity, searched, filtered by stage and paged.
   - `admin_brand_user`: one person's profile, timeline, tests with their scores, interview, analyses, coach messages, books with the current version and the list of versions, and a summary of their AI usage.
   - `admin_brand_answers`: one test's answers, with each question's words and keying. Answers come only on demand, one test at a time.
   - `admin_brand_funnel`: how many accounts are at each stage, and how many reached it.

   They are gated exactly like the console's `admin_*` functions: `is_superadmin()` and `mfa_satisfied()`, or `42501`. Each writes a line to `admin_audit` in the same transaction: `view_brand_users`, `view_brand`, `view_brand_answers` or `view_brand_funnel`, with the person or the test where there is one. A view that finds nobody is audited too.
7. **A person deletes and downloads their own brand data.**
   - `brand_delete_my_data()` deletes every brand row of the caller, and nobody else's: profile and stage, tests with answers and results, interview, analyses, books with versions and jobs, coach messages, timeline and AI usage log. The account stays. Deleting the usage log also resets the day's count of AI calls. That is accepted: the count only spares a free model's capacity, and deleting everything to win more calls also loses the tests and the book.
   - `brand_export_my_data()` returns one JSON document, `{ "format": "xomoni-brand-export", "version": 1, … }`, with all of the caller's brand data and nobody else's. Each answer comes with the words of its question, which the person saw, but never the scoring key.
8. **Two-step verification holds here too** ([ADR-0036](0036-two-step-verification-with-an-authenticator-app.md)). A restrictive policy on each person's table, and `require_second_factor()` in each function, refuse an account with an authenticator app below `aal2`.
9. **The website still holds no service-role key.** Server-side work, the AI's calls among it, runs with the person's session. Only the private content's seed is written as the database's owner, from the maintainer's computer ([ADR-0051](0051-a-trained-domain-only-brand-ai.md)).

## Consequences

- One migration gives the other brand book tasks fixed names to build on (BB.3 to BB.11). They add the gateway, the pages and the routes, not the data's rules.
- The privacy policy must say what is kept, that Xomoni's administrators can view a person's answers, results, analyses and book to support them and to check quality, which AI processor sees the answers, and how to delete and download it all (BB.10).
- The super-admin's console grows a brand section (BB.8), on the four functions. The audit log names the new actions in plain words.
- `supabase/tests/database/brand_*.test.sql` proves the rules: isolation between two people on every table, the direct writes refused, the functions, the stage, the admin's gate and audit, delete and export. `exposure.test.sql` lists the new grants and functions.
- A person who calls the functions directly can shape their own rows within the checks. If that is ever abused, rows from the server can be signed with a key only it holds.

## Amended 2026-12-01: the stage on the console's users list (#545)

The console's users list (`admin_users`, #516) shows each account's stage and last brand activity, keeps one stage, and sorts by the last activity, instead of a second list from `admin_brand_users`:

1. `admin_users` takes a `stage`, refused with `22023` when it isn't one of the eight, and gives `stage` and `brand_activity_at` with each row. The last activity is `brand_last_activity(user)`, the newest of a change of the profile, an event, an answer, an interview or coach message; only the database's own functions call it.
2. A stage is a person's brand data, so `admin_users` now writes `view_brand_users` to `admin_audit` on every call it answers, as `admin_brand_users` does, with the search, the stage and the page. It is no longer `stable`, so the Data API runs it in a transaction that may write.
3. Why one function: the list's search, sorts and pages stay one call. Two lists, one with the console's columns and one with the stages, can't be stitched page by page, since each sorts and pages its own way. `admin_brand_users` stays, for any reader that needs only the stages; the console doesn't call it.

The console names each look in its audit log in plain words, and shows a test's answers only when a super-admin asks (`admin_brand_answers`, one test at a time). Its database change is `supabase/migrations/*_admin_users_brand_stage.sql`, proven by `supabase/tests/database/admin_users_brand.test.sql`; the console is described in [`apps/web/src/modules/admin`](../../apps/web/src/modules/admin/README.md).

## Alternatives considered

- **Keep the brand data on the person's computer, as X data is.** The analyses and the book are made on the server by the brand AI, the maintainer must be able to support people and check quality, and a person must reach their book from any browser. It would also need the extension, which the brand book doesn't.
- **Let people write every table directly, with Row Level Security only.** It would let a person delete their AI usage to reset their budget, rewrite an analysis's history, or set their own stage, and it would put the scoring key in reach of the browser.
- **A service-role key on the website for the AI's writes.** One leaked key would open every account's data. Today only billing's webhook holds it, behind its own rule ([ADR-0042](0042-payments-and-entitlements-with-polar.md)).
- **The super-admin reads the tables through broader policies.** A policy can't write an audit line. A function can, in the same transaction, so every view leaves a trace.
