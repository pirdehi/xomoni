# `supabase/`: database and auth, as code

The Supabase project behind xomoni.com, described entirely by files in this folder ([ADR-0010](../docs/adr/0010-configuration-as-code.md)). The same files run the local stack and configure production.

| Path | What it holds |
| --- | --- |
| `config.toml` | Auth, API and local-stack settings. The top level is the **local** stack; `[remotes.production]` at the end holds production-only overrides (site URL, redirect URLs, Resend SMTP, the real Turnstile secret, stricter rate limits). |
| `migrations/` | The database schema, applied in order. Every file starts with a comment explaining the change. |
| `templates/` | Branded HTML for every auth email (confirmation, recovery, email change, invite, magic link, reauthentication) and the security notifications (password changed, email changed, sign-in method added, authenticator app added or removed). |
| `tests/database/` | pgTAP tests for Row Level Security, `delete_account()`, `jobs.risk_level`, the per-account caps, the daily numbers with their choice, two-step verification's `aal2` rule, and the weekly email and the health alert with their sends, the plan with Polar's webhook ledger, the product documents with their public read, the super-admin console with its log, and the brand book's data: each person's own rows, the functions that write what Xomoni makes, the private content's readers, the stage, the super-admin's audited view, and deleting and downloading one's own data, with the website's consent version and starting again after a deletion (`brand_rls`, `brand_content`, `brand_tests`, `brand_book`, `brand_admin`, `brand_data`, `brand_privacy`), the five tests' consents, what withdrawing one deletes and the super-admin's withheld answers (`brand_tests_v2_consent`, #622), other people's view by link and its rounds: only the person closes theirs, a closed round takes no answer and only the latest closed one is pooled (`brand_raters`, `brand_rater_rounds`, #619, #637), and the console's users list with each account's stage, its filter and its log (`admin_users_brand`, #545) (`supabase test db`). |
| `.env` | **Git-ignored.** Secrets referenced from `config.toml` with `env(…)`: the Google OAuth client, `TURNSTILE_SECRET_KEY`, `RESEND_SMTP_API_KEY`. Never commit it. |

## Local stack

```bash
supabase start      # Postgres, Auth, Realtime, Studio (54323) and Mailpit (54324); needs Docker
supabase status     # URLs and the local publishable key for apps/web/.env.local
supabase db reset   # re-create the database from migrations
supabase stop
```

## Email templates

Templates are Go templates rendered by Supabase Auth. Action links point to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=…&next=…`; the website verifies the token only when the person clicks ([ADR-0011](../docs/adr/0011-email-and-password-sign-in.md)). Locally every email lands in Mailpit (http://127.0.0.1:54324); in production they go through Resend from `no-reply@xomoni.com`.

The sign-up confirmation returns to where the person was going (#244): the website keeps the same-site path in the account's metadata at sign-up, and the template writes it as `next={{ with .Data.next }}{{ . }}{{ else }}/dashboard{{ end }}`. A template value can't start a link: Supabase renders with Go's `html/template`, which refuses a token after an unknown URL prefix as ambiguous, and sign-up then fails. So test a template change locally (`supabase stop && supabase start`, then the auth e2e tests) before `supabase config push`.

## Secrets and the `SUPABASE_` prefix

The CLI maps any environment variable named `SUPABASE_<SECTION>_<KEY>` onto `config.toml`, locally as well as on push. Production-only secrets therefore use other names (`TURNSTILE_SECRET_KEY`, `RESEND_SMTP_API_KEY`) and are referenced only from `[remotes.production]`, so the local stack keeps Cloudflare's always-pass test secret and Mailpit.

## Changing the schema

1. `supabase migration new <name>` and write the SQL, starting with a `--` comment.
2. Add Row Level Security policies for any new table, and grant by name what each role needs: nothing in `public` is exposed by default (`auto_expose_new_tables = false`, #149), and `supabase/tests/database/exposure.test.sql` fails for a table without Row Level Security or an unexpected grant. `anon` gets nothing unless there is a reason.
3. `supabase db reset`, then `npm run gen -w @xomoni/db` to regenerate the types.
4. After merge: `supabase db push` to production.

## The weekly email's and the health alert's key

`send_weekly_emails()` ([ADR-0031](../docs/adr/0031-weekly-email-of-the-daily-numbers.md)) and `send_health_alerts()` ([ADR-0047](../docs/adr/0047-an-email-when-x-warns-an-account.md), every five minutes) read a Resend API key, limited to sending from xomoni.com, from Supabase Vault. Until it is there, they send nothing, and the website's Settings says the alert isn't set up yet. Set it once in production from the SQL editor, or with `psql`, never in a migration or a file in the repository:

```sql
select vault.create_secret('<resend key>', 'resend_api_key');
-- to rotate it later:
select vault.update_secret((select id from vault.secrets where name = 'resend_api_key'), '<new key>');
```

## Opening sales

The plan of each account (`entitlements`), the ledger of Polar's webhooks (`billing_events`) and the switch that opens sales (`billing_settings.live`) come from one migration ([ADR-0042](../docs/adr/0042-payments-and-entitlements-with-polar.md)). Only Polar's signed webhook writes a plan, through `apply_billing_event(…)`, which only `service_role` may run. While the switch is off, every paid feature opens with a *Plus · preview* badge and no checkout is made.

The maintainer turns it on in production once the *Billing launch* section of the release issue is complete, from the SQL editor, never in a migration:

```sql
update public.billing_settings set live = true;   -- false closes sales again; neither needs a release
```

Anyone may ask whether sales are open (`billing_live()`, one boolean), so `/pricing` can say *Coming soon* to every visitor (#422). The service-role key may turn the switch too, which is how the browser tests open and close sales on the local stack.

## Seeding the brand AI's content

The brand book's instruments, knowledge-base notes and prompts ([ADR-0051](../docs/adr/0051-a-trained-domain-only-brand-ai.md)), and the form raters answer (#619, [ADR-0061](../docs/adr/0061-raters-answer-by-link-pseudonymous-released-at-three.md)), live in a private repository and in the database, never here. `tooling/brand-seed.mjs` checks a seed directory (`instruments/<key>.json`, `kb/<slug>.md`, `prompts/<key>.md`, `rater-forms/<key>.json`) with the brand module's own rules and writes it as one transaction of upserts by key or slug and version, so running it again changes nothing:

```bash
node tooling/brand-seed.mjs <seed-dir> > brand-seed.sql                 # check the seed and print the SQL: read it first
BRAND_SEED_DB_URL=<postgres-url> node tooling/brand-seed.mjs <seed-dir>   # apply it with psql (or --db-url <url>)
node tooling/brand-seed.mjs <seed-dir> --partial                         # a seed that leaves out tests, prompts or notes
```

It reports every problem in the seed and writes nothing until there is none. For an instrument or a prompt, the version seeded becomes the active one; an instrument's version that people have taken can't be changed, so a change is a new version. Locally, `apps/web/test/fixtures/brand-seed/` is a synthetic seed to try it on, and `apps/web/test/fixtures/brand-seed-v2/` holds the five tests of Phase 23 in contract v2 (a partial seed, #616, [ADR-0060](../docs/adr/0060-five-tests-basic-as-a-part-of-advanced.md)). A file with `"schema": 2` is checked as a v2 test and stored with `schema_version` 2; the four first tests are written without it. Seed v2 tests only after `20261207100000_brand_tests_v2.sql` is pushed. The raters' form, `rater-forms/perception-rater.json`, needs `20261207140000_brand_raters.sql`; links can be made once it is seeded, and a version people were invited to can't be changed either, so the seed fails rather than change it. They show on the test pages once `20261207120000_brand_tests_v2_answers.sql` is pushed and the website's `BRAND_TESTS_V2` is `on` (#617); their results pages read a finished take, with its version's scoring key, through `brand_result_input_v2` once `20261208100000_brand_results_v2.sql` is pushed (#621). Their reports' words (#636, [ADR-0070](../docs/adr/0070-the-reports-words-written-by-the-brand-ai-from-their-facts.md)) need `20261214120000_brand_report_narratives.sql` pushed first, then the prompts `report.basic` and `report.advanced` seeded; until both are there, every report shows from its scores, as before. In production, seed only after the brand book's migration is pushed, printing the SQL first as a dry run. Prefer `BRAND_SEED_DB_URL` to `--db-url`, which shows in a process list and the shell's history.

## Changing auth or API settings

Edit `config.toml`, restart the stack (`supabase stop && supabase start`), run the auth tests (`npm run test:e2e -w @xomoni/web`), then after merge:

```bash
supabase config push --project-ref ueegjwwmuuxlxyibgokx
```

The CLI prints `Loading config override: [remotes.production]` and a diff before applying it.

## Rules

- Production project: `xomoni` in the personal "Omid Pirdehi" organization. Never use another organization.
- The schema stores job status only: no post text, likes, X credentials or cookies ([ADR-0004](../docs/adr/0004-x-data-stays-local.md)).
- Every table has Row Level Security; `delete_account()` deletes only the caller.
