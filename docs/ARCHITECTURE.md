# Xomoni architecture

This document describes how Xomoni is built, the rules that keep it that way, and how those rules are checked. It is the entry point for anyone changing the code, human or AI.

- Why things are the way they are: [decision records](adr/README.md).
- What Xomoni must never do toward X: [safety playbook](PLAYBOOK.md).
- How to contribute: [CONTRIBUTING.md](../CONTRIBUTING.md).
- What is done and what is left: [roadmap](ROADMAP.md).

## Architecture at a glance

| Question | Answer |
| --- | --- |
| What architecture is this? | A **modular monolith** in an npm workspaces monorepo. The website uses **hexagonal architecture (ports and adapters)** in vertical feature modules, with the Clean Architecture dependency rule. The extension is **layered by JavaScript context around a shared kernel**, with its engine behind ports (a hexagonal core, [#11](https://github.com/pirdehi/xomoni/issues/11)). |
| Is it SOLID? | SOLID is a set of principles for the code inside each part, not an architecture. Each principle maps to concrete code in [ADR-0015 §2](adr/0015-architecture-styles-principles-and-patterns.md#2-how-the-solid-principles-show-up). |
| Which design patterns? | Ports and adapters, composition root, use case, observer, state machine, table-driven strategy, command, sliding-window rate limiter, circuit breaker, retry with backoff and others, each with the file it lives in: [ADR-0015 §3](adr/0015-architecture-styles-principles-and-patterns.md#3-design-patterns-in-use). |
| How is it enforced? | The dependency rules in [§7](#7-enforced-rules) (`npm run arch`), strict TypeScript and lint ([ADR-0016](adr/0016-strict-typescript-and-type-aware-lint.md)), the documentation gate, and backend and frontend tests with coverage thresholds ([testing](TESTING.md)), all in `npm run verify` and CI ([§8](#8-quality-gates)). |

## Principles

1. **The person stays in control.** Only the extension, on the person's own computer, acts on X. The website shows status; it can't start, steer or approve deletions ([ADR-0006](adr/0006-website-is-view-only.md)).
2. **Work within X's protections, never around them.** Xomoni drives X's own UI at a human pace and stops when X pushes back. No header forging, captcha solving, cookie handling or detection evasion ([ADR-0002](adr/0002-drive-x-ui-not-the-api.md), [ADR-0003](adr/0003-no-credentials-no-evasion.md)).
3. **X data stays in the browser.** Post text, likes and the inventory never leave the extension. The cloud stores job status only ([ADR-0004](adr/0004-x-data-stays-local.md)).
4. **Boundaries are enforced, not just described.** Layer and dependency rules are code ([`.dependency-cruiser.cjs`](../.dependency-cruiser.cjs)); a forbidden import fails the build.
5. **Undocumented code doesn't merge.** Every exported symbol has a doc comment, every unit has a README, and every decision has a record ([ADR-0009](adr/0009-documentation-is-a-merge-gate.md)).

## 1. System context

```mermaid
flowchart LR
  person(["Person<br/>(owner of an X account)"])
  ext["Xomoni extension<br/>Chrome MV3, on the person's computer"]
  web["xomoni.com<br/>Next.js on Vercel"]
  x[("x.com<br/>X's own web app")]
  sb[("Supabase<br/>Auth · Postgres · Realtime")]
  google["Google<br/>OAuth"]
  resend["Resend<br/>account emails"]
  turnstile["Cloudflare Turnstile<br/>bot check"]
  gh[("GitHub Releases<br/>signed zips")]
  zai["Z.ai<br/>the brand AI's model"]

  person -- "starts and watches cleanups" --> ext
  person -- "signs up and in, follows progress" --> web
  ext -- "clicks X's own buttons in a normal tab" --> x
  ext -. "job status only, with a device token (ADR-0018)" .-> sb
  ext -. "a zip install's one-click update: a signed release, downloaded on the person's click (ADR-0033)" .-> gh
  web <-. "same browser: one sign-in, stop or ask, and read the Library, Watch, health, settings and replies, change settings, hand over a cleanup plan (externally_connectable, ADR-0025, ADR-0027, ADR-0028, ADR-0029, ADR-0030)" .-> ext
  web -- "auth, reads status, live updates" --> sb
  web -- "captcha widget on auth forms" --> turnstile
  web -. "the brand AI: our prompts and notes, the person's brand data, from the server only (#540)" .-> zai
  sb -- "sign-in with Google" --> google
  sb -- "verifies captcha tokens" --> turnstile
  sb -- "confirmation, reset and security emails (SMTP)" --> resend
```

### Trust zones

| Zone | Trust | What lives there | Rule |
| --- | --- | --- | --- |
| x.com page | Untrusted | X's JavaScript, X's DOM | Xomoni only reads X's responses and clicks visible controls. The page-world script never sends requests. |
| Extension | Trusted executor | Engine, inventory, activity log, settings (IndexedDB) | The only component that acts on X. Owns all X data. |
| Website | View-only | Account, live job status | Can't start or approve actions on X. In the same browser it may sign the extension in or out (ADR-0025), pause or cancel a job, open Xomoni's pages, and ask to resume a job, which only the person approves in Xomoni (ADR-0027). There it may also read the Library, Watch, account health, settings and replies (the person's own, and others' to the person, ADR-0030) from Xomoni, at most 100 items at a time, kept in the page's memory only (ADR-0028), and change a few settings, which Xomoni checks against its own safety rules and logs (ADR-0029). A cleanup planned there only fills in Xomoni's Cleanup page, where the person confirms it (#235). |
| Cloud (Supabase) | Status store | Accounts, devices, job counters and states; the brand book's data, which the person gives on xomoni.com (ADR-0050) | Never stores post text, likes, X credentials or cookies. Row Level Security on every table. |
| Z.ai (the brand AI's model, #540) | Processor | Nothing Xomoni keeps: each request is answered and done | Reached only from the website's server, never from a browser. Gets only what one task needs: our prompt and notes, and the person's brand data as data, never X content. The key is a server secret, and every call is logged without text. |

## 2. Containers

```mermaid
flowchart TB
  subgraph Browser["The person's browser"]
    direction TB
    dash["Dashboard page<br/>apps/extension/src/ui + engine"]
    sw["Service worker<br/>apps/extension/src/background"]
    cs["Content script (isolated world, x.com tab)<br/>apps/extension/src/content"]
    inj["Page-world interceptor (x.com tab)<br/>apps/extension/src/inject"]
    idb[("IndexedDB<br/>Dexie")]
  end
  subgraph Vercel
    next["Next.js app<br/>apps/web"]
  end
  subgraph Supabase
    auth["Auth"]
    pg[("Postgres + RLS")]
    rt["Realtime"]
  end

  dash <-- "runtime messages" --> cs
  inj -- "private MessageChannel<br/>(X's responses, rate-limit headers)" --> cs
  cs -- "observations" --> sw
  sw --> idb
  dash --> idb
  next --> auth
  next --> pg
  next -. "browser subscribes" .-> rt
  rt --- pg
```

## 3. Repository layout

The repository is an npm workspaces monorepo ([ADR-0007](adr/0007-npm-workspaces-monorepo.md)). Each unit below has a README that states its responsibility, dependencies and rules.

| Unit | Responsibility |
| --- | --- |
| [`apps/extension`](../apps/extension/README.md) | The Chrome extension. The only part that acts on X. |
| [`apps/extension/src/background`](../apps/extension/src/background/README.md) | Service worker: stores observations, opens the dashboard, handles notification clicks. |
| [`apps/extension/src/content`](../apps/extension/src/content/README.md) | Content script in the x.com tab: X selectors, user-equivalent actions, response matching. |
| [`apps/extension/src/inject`](../apps/extension/src/inject/README.md) | Page-world script: reads X's own GraphQL responses and rate-limit headers. Never sends. |
| [`apps/extension/src/engine`](../apps/extension/src/engine/README.md) | Job runner, pacing limiter, safety policy, cleanup, scan, watch and archive strategies. |
| [`apps/extension/src/shared`](../apps/extension/src/shared/README.md) | Types, IndexedDB schema, parsers, filters, settings: the extension's kernel. |
| [`apps/extension/src/cloud`](../apps/extension/src/cloud/README.md) | Connects the browser to a xomoni.com account with a one-time code and reports job status only (ADR-0018); hears the account's plan in the answer, kept in IndexedDB with 7 days of grace offline (ADR-0042). |
| [`apps/extension/src/update`](../apps/extension/src/update/README.md) | One-click updates of a zip install: a signed release from GitHub, checked, then written into Xomoni's own folder ([ADR-0033](adr/0033-one-click-updates-for-the-zip-install.md)). |
| [`apps/extension/src/ui`](../apps/extension/src/ui/README.md) | The dashboard (React). |
| [`apps/extension/src/dev`](../apps/extension/src/dev/README.md) | UI preview with demo data; never shipped. |
| [`apps/web`](../apps/web/README.md) | xomoni.com: landing and legal pages, sign-in, the live dashboard. |
| [`apps/web/src/modules/admin`](../apps/web/src/modules/admin/README.md) | The super-admin console at `/product` (#516, ADR-0048): its own sign-in at `/product/login`; an overview of accounts, browsers and jobs; every account, searchable, sortable and paged (TanStack Table), with sign out everywhere, suspend and restore, and delete, each in an audit log; the maintainer's private plan; Xomoni's own brand book (#599) and its design system, Sky material (#643), plain data in `domain/` shown view-only; and the project's technical documentation (#646), [`TECHNICAL.md`](TECHNICAL.md) drawn view-only by a small Markdown reader in `domain/` from a copy `npm run technical-doc` writes. Only through database functions that check for a super-admin themselves; the proxy answers anyone else with a real 404 before a page renders. |
| [`apps/web/src/modules/algorithm`](../apps/web/src/modules/algorithm/README.md) | The digest of X's open ranking code at `/algorithm` (#430, [ADR-0046](adr/0046-a-public-digest-of-xs-open-ranking-code.md)): digest files in the repository, drafted by a monthly workflow from X's public repository only and published by a maintainer, checked strictly when the site is built, and shown as static text pages, published ones only, with no cookie and no request. |
| [`apps/web/src/modules/billing`](../apps/web/src/modules/billing/README.md) | Payments with Polar ([ADR-0042](adr/0042-payments-and-entitlements-with-polar.md)): Polar's signed webhook (`POST /api/billing/webhook`), the only writer of plans with *Refresh*, through the one client that holds Supabase's service-role key; checkout, the customer portal and ending a subscription before an account is deleted, as Server Actions; reading a person's plan for `/pricing` and `/account/billing`, its pages (#422), shown with the other pages for paid plans (`BILLING_PAGES`); the website's one gate of a paid part (#423): the server decides with `planAccess` from the plan it reads with the person's session (`featureAccess`), and `PlanGate` draws the answer, so the dashboard's Reach asks Xomoni nothing for a plan without it. |
| [`apps/web/src/modules/brand`](../apps/web/src/modules/brand/README.md) | The brand book (Phase 21, #539, [ADR-0050](adr/0050-brand-data-on-xomonis-server.md), [ADR-0051](adr/0051-a-trained-domain-only-brand-ai.md), [ADR-0052](adr/0052-non-clinical-psychometrics.md)): for now its `domain/`, pure (the instruments' contract and the scoring engine, the five tests v2's scoring and derived results in `domain/scoring-v2/` on plain inputs (#618), the answers' rule, the journey's stages, the book's twenty sections and its blocks with their limits, the private content's shape), the seed's adapter in `infrastructure/`, which checks a seed directory and writes it as idempotent SQL for `tooling/brand-seed.mjs`, and its content model for other modules in `server/content.ts` (#540). Its rules on data are the database's: Row Level Security, the functions that write what Xomoni makes, and the super-admin's audited view. The start, the consent and the four tests are in every layer (#541): use cases on a `BrandStore` port and its Supabase adapter, a per-person limit on answer writes, the pages' data, Server Actions and the answers route (`/api/brand/answers`) in `server/`, the browser's answer saver in `client/`, and the pages in `ui/`. All of it is behind the `BRAND_BOOK` switch, read only in `server/flag.ts`: off, the proxy answers every brand page with the site's 404 before the session. The person's control of their own (#547): the consent's anchor and AI processor in `domain/privacy.ts` (the consent's version and points are the start page's); the privacy policy's section at `/privacy#brand-book` and the terms' clause; and *Your brand data* on /account, for someone with a brand profile, which downloads it all as one JSON file through `GET /api/brand/export` (the site's own pages only, 5 in any 10 minutes, `Cache-Control: no-store`) and deletes it all with a Server Action once `delete` is typed, both with the person's own session and outside the switch. The interview and the three analyses are in every layer too (#542): they call the brand AI through its gateway (`modules/brand-ai`, here `server/ai.ts`), store the interview as turns and each analysis with what it was built from, and add the interview's and the analyses' Server Actions, limits and pages. My Brand Book is the dashboard's first section (#544), and since #565 the website is brand first: `/brand` is Your brand roadmap, home after sign-in (`domain/roadmap.ts`, `application/roadmap.ts`, `ui/roadmap.tsx`): eight steps from the stored stage, the tests and the analyses, each with what it gives, how long it takes and its status, the four tests and the three analyses as sub-steps, one primary button, and once the book is ready the brand at a glance; its pages sit in the dashboard's own menus (`modules/dashboard`'s `DashboardLayout`), brand first (*My brand*, then *Tools for X*, then *Account*), with a card on the dashboard's Overview (`server/entry.ts`). The landing, `GET /auth/landing` (`server/landing.ts`), is where an email sign-up's confirmation, a Google sign-in and a sign-in that asked for no page go: every account lands home on the roadmap unless it asked for a page, and a new account (no brand profile, its email confirmed within the last 30 minutes) is recorded as signed up, once, never from a password sign-in (`?from=sign-in`). The coach is in every layer too (#546): its rules in `domain/coach.ts` (the question's limit, the history window, which leaves out refused exchanges, and the fit to the gateway's size cap), what it is told from `domain/ai-input.ts`'s builder, its use cases on the same store, which keeps each question and answer in `brand_coach_messages` with the guardrail's verdict, a Server Action with its own limit, and its page at `/brand/coach`. The brand book is in every layer too (#543): its jobs, its editing operations and its versions in `domain/`, use cases on a `BookStore` port and a `BookAi` port (`application/book.ts`), their Supabase adapter on the book's tables and functions, each section its own call through the gateway (`server/book-ai.ts`), its Server Actions (their work in `server/book-actions.ts`, exposed by `server/actions.ts`), limits and pages, and its pages in `ui/`: the book made section by section and resumed from its jobs, the reader on the shared renderer `ui/blocks.tsx` (#545), the block editor on Fluent's fields, the versions and the A4 print view (its paper rules in `app/globals.css`). The visual identity is in it too (#566): a seventh kind of block, `typography`, names a heading font and a body font from a curated list of fifteen open-licensed families (`domain/fonts.ts`, refused otherwise by the contract and by the database's `brand_book_fonts()`), self-hosted with `next/font` in `ui/fonts.ts` (fetched at build time, served from the site's own `/_next/static/media/`, declared only by the pages that draw a book and never preloaded, so no browser asks a font service); each font is drawn as a specimen in itself (`ui/type-specimen.tsx`); a palette's text and background neutrals are checked for WCAG AA's 4.5:1 (`domain/contrast.ts`), and a failing pair is said calmly with the nearest colour that passes (`ui/palette-check.tsx`); and *Your brand at a glance* (`domain/glance.ts`, `application/glance.ts`, `server/glance.ts`, `ui/glance.tsx`) puts the primary archetype, the personality in a line, the palette, the two fonts, the goal and the 90-day plan's first step on one card. The fonts' licenses are in `licenses/fonts/` and [`THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md). Other people's view is in every layer too (#619, [ADR-0061](adr/0061-raters-answer-by-link-pseudonymous-released-at-three.md)): the rater form's own small shape (`domain/rater-form.ts`) and the links' rules (`domain/raters.ts`), use cases on a `RaterStore` (the person's) and a `RaterLinkStore` (a link by its token alone), their Supabase adapter, the person's page `/brand/raters` with two Server Actions, and the rater's page `/rate/<token>` with its route `POST /api/rate`, which need no account, are limited per address and per link, and send no `Referer` and no index. The five tests of Phase 23 have their contract (#616, [ADR-0060](adr/0060-five-tests-basic-as-a-part-of-advanced.md)): `domain/instrument-v2.ts`, a test made of parts of eight kinds (Likert, choice, forced choice, cards, two-pole sliders, written prompts, gated sections with an opt-in and mood checks, and the rater form), every part and question basic or advanced with basic a part of advanced, its references (the results page's sources list), and optional credit and norms; the seed tool checks it, and `brand_instruments` stores it with `schema_version` 2. Their pages are in every layer (#617), behind their own switch `BRAND_TESTS_V2` (`server/tests-v2-flag.ts`: `on`, `sample`, or off; a Vercel preview with it unset shows only the synthetic sample at `/brand/tests/v2/sample`): the answers' rule per kind in `domain/answers-v2.ts` (the same as the database's trigger), use cases on a `TestsV2Store` port and an `AdvancedAccessPort` (a stub saying `active` for everyone until the payment task, #620: payment comes last) in `application/tests-v2.ts`, its Supabase adapter, the route `/api/brand/v2/answers` sharing the four tests' per-person limit, three Server Actions, and one component per kind in `ui/v2-*.tsx`, run one part per page with every answer saved as given and each test's sources at its foot. Their consents and safety (#622, [ADR-0063](adr/0063-the-five-tests-consents-and-the-support-card.md)): the five tests', the mood checks' and each opt-in section's consents as rows of `brand_consents` (versioned, the age confirmed, withdrawn by deleting what each covered), their scopes, versions and rule in `domain/consent-v2.ts`, the support card's deterministic rule in `domain/support.ts`, the use cases in `application/consent-v2.ts`, the overview's consent form and the gate's mood-checks box in `ui/`, and *Your consents to the five tests* on /account (`server/consents-v2.ts`, outside the switch); the super-admin's console withholds every mood, private answer and opt-in section's answer. Their results are in every layer too (#621, [ADR-0062](adr/0062-results-scored-on-the-server-from-the-takes-own-test.md)): the contract's optional, private report key (`domain/report-key-v2.ts`: the type lens, the career map, the drives, the lines and the echoes), the person's finished take with its test's full definition read as them through `brand_result_input_v2(key)`, scored by #618's scorers through one adapter (`application/score-v2.ts`) on every read, nothing stored, and a deterministic report (`domain/report-v2.ts`) whose every sentence names the score or the shared words it rests on, with the population comparison phrased exactly and the person's own position, at `/brand/tests/v2/<test>/results`; others' view of the perception test only from a closed round of three answers or more (`domain/raters-release.ts`, behind a port until #619 merges); and the brand book's sections and the coach read the readings by name (`domain/results-ai-v2.ts`). |
| [`apps/web/src/modules/brand-ai`](../apps/web/src/modules/brand-ai/README.md) | The brand AI gateway (#540), server only, for the Brand Book: one task runner for the analyses, the brand book's sections, the interview and the coach, behind ports for the prompts, the knowledge, the usage log, the daily budget and the model. Each task is checked and size-capped and its budget read before any call; knowledge notes come by the knowledge base's own tags; the person's data and the notes go as one JSON object in the user message, never in the system message; the model answers JSON in each prompt's shape, checked against the task's schema and the clinical rules, with one retry fed the problem; the coach runs behind the domain guardrail on its question and on its own answer; every call is logged with no text. Z.ai's OpenAI-compatible API with `fetch`, a timeout, backoff with jitter on 429 and 5xx, and one request at a time; a deterministic fake AI for the tests (`BRAND_AI_FAKE=1`, refused in production); the guardrail's eval harness (`tooling/brand-ai-eval.mjs`). The Brand Book's tasks call `server/gateway.ts`'s `runBrandTask`, and the coach its `brandAiCallsLeft` for the questions left today (#546), which run with the person's own session through `brand_prompt`, `brand_kb_search`, `brand_log_ai_usage` and `brand_ai_calls_today`, and checks sections and analyses with `modules/brand`'s content model (its `server/content.ts`). |
| [`apps/web/src/modules/auth`](../apps/web/src/modules/auth/README.md) | Identity: sign-up with email confirmation, sign-in (password or Google), two-step verification with an authenticator app, password reset, email and password changes, sessions, account deletion. Signing in and signing up open in a window over the page a visitor is on: the root layout's `@auth` slot intercepts `/login`, `/signup`, `/forgot-password` and the code page when the client router goes there, and the same addresses opened directly are pages of their own; the other pages around an account (the new password, `/welcome`, `/connect`, the emails' stop pages) are the same window on a page of its own (#606), and the code page opened directly and an emailed link's page stand in a dialog over the hero's painting (#608, [ADR-0059](adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)). |
| [`apps/web/src/modules/dashboard`](../apps/web/src/modules/dashboard/README.md) | Devices and live job status. |
| [`apps/web/src/modules/extension`](../apps/web/src/modules/extension/README.md) | The Xomoni extension in this browser: finding it, and one sign-in for the site and the extension (ADR-0025). |
| [`apps/web/src/modules/landing`](../apps/web/src/modules/landing/README.md) | The landing page at `/`, which tells Xomoni as *Your Brand Management System*, brand first since #548 (the founder's direction of 2026-12-02; #528 and a digital footprint manager, #313, before): a service that designs the person's brand with them, gives them their brand book and helps them live it on LinkedIn and X, then the tools for LinkedIn and X; and the install guide at `/install`, with its install questions; and since #638 the services' pages, `/services` and one landing page per service (Brand book, Footprint, Planning) on one template, which the header's *Services* menu leads to. A pure `domain/` (the service's four steps, each open only while the `BRAND_BOOK` switch is on and *opening soon* while it is off, with what comes after the brand book *coming next*; the tools, *available on X today* only for what the extension ships on X and LinkedIn *coming*, with no date, #548; the install guide's rules for each browser and computer, #299, which illustration each step shows and how it is drawn for the browser, #299, the questions' anchors, #306, and which store's button each browser gets, #304), a `server/` that reads the switch from the environment only, so the page stays static (#548), and a `ui/` layer, whose illustrations are schematic SVG drawn on the theme's tokens with CSS motion, never recordings. The home page's hero, *the threshold scene* (#571, [ADR-0053](adr/0053-the-home-hero-is-a-painting.md)), is the one exception to ADR-0019: a painting drawn on the server from a seeded geometry in `domain/hero-scene.ts` and, for its traveller (#595), a typed tree of SVG elements written by `tooling/hero-traveller.mjs` and rendered from a whitelist of tags and attributes, never as raw HTML, static SVG with its own colours in one CSS Module, where only the four questions' cycle and its pause control run in the browser, every moving part its own composited element. Everything below it is painted too (#577 and the founder's redesign of 2026-12-05, [ADR-0056](adr/0056-the-home-page-is-painted-throughout.md)): How it works with the hero's near clouds hanging over its top, then the story as one sky passing through a day (the brand book, the content strategy, the publishing rhythm and the digital footprint, then the values, privacy, the questions and the first step), static SVG from `domain/steps-scene.ts`, `domain/day-sky.ts` and `ui/story-art.tsx` in two more CSS Modules, with a phone layout of its own and a dock that holds the call to action on a phone. What the page says about the brand book (its way in through sign-up to `/brand/start`, the privacy policy's section, the AI processor, the book's sections by layer) comes from `modules/brand`'s `ui/facts.ts`. On a computer, the install button is the store's own once a store lists Xomoni for the browser, else a link to /install (#304); on a phone, where Xomoni can't be installed, it becomes *Send to my computer* (#243), `modules/extension`'s, which Xomoni's dialog uses too. |
| [`apps/web/src/modules/product-docs`](../apps/web/src/modules/product-docs/README.md) | The product document at `/product/document` (ADR-0048), public by link in Persian and English ([ADR-0049](adr/0049-a-public-product-document-in-persian-and-english.md)): kept only in the database, served sandboxed under its own Content-Security-Policy. Anyone reads the newest published version of each language. A super-admin also gets the older versions (`?v=`), and the versions and uploads at `/product/documents` in the super-admin console. |
| [`apps/web/src/shared`](../apps/web/src/shared/README.md) | Site config, Supabase clients, layout components shared by every module. |
| [`packages/db`](../packages/db/README.md) | The typed contract of the database, generated from the migrations. |
| [`packages/bridge`](../packages/bridge/README.md) | The messages xomoni.com and the extension exchange in one browser, with strict parsers, and Xomoni's fixed ids in the stores (#302): one contract for both apps (ADR-0025). |
| [`packages/consent`](../packages/consent/README.md) | The informed-consent text shown before an X account's first job: one source for the extension, `/risks` and the README. |
| [`packages/entitlements`](../packages/entitlements/README.md) | Xomoni's plans, the list of paid features and `hasPlan()`, the one check of a paid feature, with the offline grace and the `XOMONI_PAYWALL=off` build ([ADR-0042](adr/0042-payments-and-entitlements-with-polar.md)): one rule for the extension and xomoni.com. Pure, with 100% coverage. |
| [`packages/fluent-theme`](../packages/fluent-theme/README.md) | Xomoni's Fluent UI themes (ADR-0019): the brand ramp and the light and dark themes, one source for the extension and xomoni.com. |
| [`supabase`](../supabase/README.md) | Migrations, auth settings and email templates, as code ([ADR-0010](adr/0010-configuration-as-code.md)). |

`tooling/` holds repository checks (the documentation gate, the `verify` runner, the user scenarios check, the check for remotely hosted code in the extension's build, the README generator that writes both READMEs' feature list and status from `docs/features.json`, git hook setup), the release and store scripts ([releasing](RELEASING.md)), the monthly draft of the algorithm digest ([guide](guides/ALGORITHM-DIGEST.md)), the brand seed, which checks the brand AI's private content and writes it to the database (`tooling/brand-seed.mjs`, [ADR-0051](adr/0051-a-trained-domain-only-brand-ai.md)), and the generator of the home hero's traveller, which writes his figure as typed data for `modules/landing` (`tooling/hero-traveller.mjs`, #595), and `docs/` holds this document, the ADRs, the playbook, research, each user-facing task's [user scenarios](scenarios/README.md), the [store listing](STORE-LISTING.md), how-tos in `guides/` and dated reports in `reports/<yyyy-mm>/`, all on [one map](README.md).
`tooling/` holds repository checks (the documentation gate, the `verify` runner, the user scenarios check, the check for remotely hosted code in the extension's build, the README generator that writes both READMEs' feature list and status from `docs/features.json`, git hook setup), the release and store scripts ([releasing](RELEASING.md)), the monthly draft of the algorithm digest ([guide](guides/ALGORITHM-DIGEST.md)), and the brand AI's guardrail eval ([`brand-ai`](../apps/web/src/modules/brand-ai/README.md#the-eval-harness)), and `docs/` holds this document, the ADRs, the playbook, research, each user-facing task's [user scenarios](scenarios/README.md), the [store listing](STORE-LISTING.md), how-tos in `guides/` and dated reports in `reports/<yyyy-mm>/`, all on [one map](README.md).

## 4. Website (`apps/web`)

The website follows a **modular, hexagonal** design ([ADR-0008](adr/0008-hexagonal-modules-for-the-website.md)). Routes in `src/app` are thin; behavior lives in feature modules under `src/modules`, each split into layers with one-way dependencies.

```mermaid
flowchart LR
  app["app/<br/>routes, pages"] --> server["server/<br/>composition root,<br/>Server Actions, DAL"]
  app --> ui["ui/<br/>React components"]
  ui --> actions["server/actions.ts<br/>('use server')"]
  ui --> client["client/<br/>browser composition root"]
  ui --> domain
  server --> application["application/<br/>use cases + ports"]
  server --> infrastructure
  client --> infrastructure["infrastructure/<br/>Supabase adapters"]
  client --> application
  infrastructure --> application
  application --> domain["domain/<br/>pure rules and types"]
  infrastructure --> sdk[("@supabase/*<br/>@xomoni/db")]
```

| Layer | Contains | May import | Must not import |
| --- | --- | --- | --- |
| `domain/` | Types, value rules, error codes, messages. Pure functions. | Its own `domain/` (and `zod`) | Anything else: no React, Next.js, Supabase or I/O |
| `application/` | Use cases and the **ports** (interfaces) they need | Its own `domain/` and `application/` | Adapters, frameworks, SDKs |
| `infrastructure/` | **Adapters** implementing ports with Supabase; row ↔ domain mappers | `domain/`, `application/`, `shared/supabase`, `@supabase/*`, `@xomoni/db` | `ui/`, `server/`, `client/`, `app/` |
| `server/` | Server composition root: wires use cases to adapters per request; Server Actions; route handler bodies; the Data Access Layer (`currentViewer`) | Everything in its module, other modules' `server/`, `shared/` | `client/` |
| `client/` | Browser composition root (for example the Realtime feed) | `domain/`, `application/`, `infrastructure/`, `shared/supabase/browser` | `server/` |
| `ui/` | React components and hooks | `domain/`, `client/`, `server/actions.ts`, `shared/ui`, `shared/config`, other modules' `ui/` | `application/`, `infrastructure/`, Supabase |

Other rules for the website:

- **Routes are thin.** A page or route handler composes a module's `server/` and `ui/`; it never reaches into a module's internals.
- **Modules talk through their public surface** (`server/` and `ui/`), never through another module's domain or adapters.
- **The Supabase SDK stays behind adapters.** Only `shared/supabase` and `infrastructure/` folders import `@supabase/*` or `@xomoni/db`.
- **Server code says so.** Files in `server/` import `server-only`, so importing them from a Client Component fails the build. Server Actions (`actions.ts`) start with `'use server'`.
- **Every action re-checks the session.** The proxy's redirects are a convenience; pages use `requireViewer()` and Server Actions verify the user again. The super-admin console (#516) adds one gate in the proxy: anyone signed in who isn't a super-admin gets the site's 404 with a real 404 status before a console page renders, since a page's own `notFound()` streams inside a 200 under Cache Components; its pages and actions still check `requireSuperadmin()`, and its database functions check again. Exactly `/product/document`, the public product document (ADR-0049), is outside the gate, and its route decides what each person gets. The brand book's pages (#541) have a gate of their own in the proxy, before the session's: while the `BRAND_BOOK` switch is off, everyone gets the site's 404 with a 404 status; its pages, actions and route check the switch again. A rater's link (`/rate/<token>`, #619) is the one brand page outside the proxy and without a session: the token, of which the database keeps only a hash, is the key; it works while the switch is on or in preview, and a token that names no link is the site's 404. The landing after a sign-in (`/auth/landing`, #544, #565) is a route handler, outside the proxy: it follows only a same-site `next` and reads nothing while the switch is off.
- **Two-step verification is checked on the server** ([ADR-0036](adr/0036-two-step-verification-with-an-authenticator-app.md)). For an account with an authenticator app, a session is signed in only once it gave a code: the access token's `aal` claim is `aal2`. `requireViewer()`, `requireAccount()`, the proxy and the delete action send a session below it to `/login/two-factor`; the database's policies refuse it too. What pages show agrees: the header offers Sign in until the code, reading the session cookie in the browser for display only (#610).
- **Security headers on every response.** A static Content-Security-Policy (scripts only from the site and Turnstile, connections only to the site and its Supabase project, no framing, Trusted Types with one `default` policy installed by `src/instrumentation-client.ts`, violations reported to `/api/csp-report`), HSTS, `nosniff`, a strict referrer policy, `Cross-Origin-Resource-Policy: same-origin` (except the email logo, the icons and the share cards, which other sites load to preview a link) and a `Permissions-Policy` that turns off unused features. State-changing route handlers check the `Origin`. The site never renders raw HTML, and every end-to-end test fails on a policy violation ([ADR-0014](adr/0014-security-headers-and-a-static-csp.md)).
- **Interactive auth runs in the browser.** Sign-up, sign-in, reset and the other credential forms call Supabase Auth from the person's browser through `modules/auth/client`, so Supabase's per-IP limits and the captcha apply to the person rather than to our server ([ADR-0011](adr/0011-email-and-password-sign-in.md)). The server reads and verifies the resulting session cookie.

A flow, end to end (signing up with email). The use case is the same code in the browser and in tests; only the gateway changes.

```mermaid
sequenceDiagram
  participant P as Person (browser)
  participant UI as auth/ui SignUpForm
  participant C as auth/client browserAuth
  participant UC as auth/application signUp
  participant GW as auth/infrastructure SupabaseAuthGateway
  participant SB as Supabase Auth
  participant M as Resend (Mailpit locally)
  P->>UI: name, email, password (+ Turnstile token)
  UI->>C: browserAuth.signUp(form)
  C->>UC: signUp(deps, input)
  UC->>UC: validate (domain/credentials), normalize email
  UC->>GW: signUp(email, password, captchaToken, emailRedirectTo)
  GW->>SB: auth.signUp
  SB->>M: "Confirm your Xomoni account" → /auth/confirm?token_hash=…
  UC-->>UI: { ok, email } (same answer if the account already exists)
  P->>UI: opens the link → /auth/confirm → clicks Confirm
  UI->>C: browserAuth.confirmEmailLink(query)
  C->>GW: verifyEmailLink (domain/email-link checks it first)
  GW->>SB: auth.verifyOtp → session cookie
  UI-->>P: /auth/landing → /brand, the brand roadmap, while the brand book is on (#565), else /dashboard
```

The other flows (sign-in, password reset, email change, Google) follow the same path. A sign-in that asks for no page goes through the landing too, marked `?from=sign-in`, which lands home and records nothing (#565): the brand roadmap while the brand book is on, the dashboard while it is off; they are described in the [auth module README](../apps/web/src/modules/auth/README.md) and tested end to end in `apps/web/e2e`.

## 5. Extension (`apps/extension`)

The extension runs in four JavaScript contexts, which is why it is split into areas:

| Context | Area | Can use |
| --- | --- | --- |
| Dashboard page (extension origin) | `ui/` + `engine/` + `cloud/` + `update/` | `chrome.*`, IndexedDB, React, `fetch` to xomoni.com's cloud (status only), and to this repository's GitHub releases for a one-click update (ADR-0033) |
| Service worker | `background/` + `cloud/website.ts` | `chrome.*`, IndexedDB, messages from xomoni.com's top frame (`@xomoni/bridge`: a hello, a one-time code to pair or sign in, a sign-out; ADR-0024, ADR-0025), `fetch` to xomoni.com's cloud to trade a code or end a token |
| x.com tab, isolated world | `content/` | DOM of x.com, `chrome.runtime` messaging |
| x.com tab, page world | `inject/` | X's `fetch`/XHR responses (read-only), a `MessagePort` to the content script |

`shared/` is the kernel every area may use; `shared/vault/` holds the vault (ADR-0043): the one importer of X's files, the analytics CSV, the ledger, the timeline, the reminder and the open export (ADR-0044), with the Vault page in `ui/` and its summary for xomoni.com in `cloud/website-reads.ts`. The other areas don't import each other, with three exceptions: `ui/` drives `engine/`, because the dashboard page runs the engine (`background/` is allowed to as well, but doesn't today), `ui/` starts `cloud/`, which reports job status to xomoni.com while the dashboard is open, and `ui/` offers `update/`, the one-click update of a zip install (ADR-0033). The engine never imports `cloud/`, so work on X never waits on that network. These are the `ext-*` rules below. The engine's core depends on ports, not on Chrome (#11): `engine/ports.ts` defines `XTab` (the worker tab), `Notifier` and `Presence` (whether the person is away, and keeping the display on), `engine/platform.ts` is the composition root that wires the Chrome adapters (`worker-tab.ts`, `shared/notify.ts`, `presence.ts`) and creates the dashboard's `runner`, and `JobContext` and `Runner` receive the ports. Rule `ext-engine-core-uses-ports` and an ESLint rule against `chrome` in the core keep it that way; tests run the engine on fake ports.

The extension has a signed-out state of its own ([ADR-0023](adr/0023-sign-out-of-xomoni-in-the-extension.md)), `signedOut` in `kv`.
- While it is set, the dashboard has no active account and the service worker records nothing from X pages but X's rate limits.
- `ui/sign-out.ts` signs out in order:
  - pause the job and wait for the runner's lock;
  - disconnect from xomoni.com;
  - remove the account's data if chosen;
  - close the X window;
  - open X's own sign-out page if chosen.
- Signing in again takes the person's *Continue as @handle*, or *Sign in to xomoni.com*.

A zip install can update itself in one click ([ADR-0033](adr/0033-one-click-updates-for-the-zip-install.md), #305):
- the person picks the folder Xomoni was loaded from once, and Xomoni checks that it holds this Xomoni at this version;
- on *Update now*, only while no job runs, `update/` downloads the release from this repository's GitHub releases and checks its Ed25519 signature (the release workflow holds the key; the extension trusts `update/release-keys.json`);
- it checks every path, the manifest's version, and that it asks for no more access and no newer browser;
- then it writes the files into that folder under the runner's lock, all or nothing, never over the backup of an update that didn't finish, and calls `chrome.runtime.reload()`;
- the id, and with it every byte of data, stays.

A store build (`npm run build:store`) puts a stand-in in place of the dashboard's update component, so nothing in it imports `update/`, and drops the GitHub access from its manifest: a store updates Xomoni itself.

One sign-in covers xomoni.com and the extension in the same browser ([ADR-0025](adr/0025-one-sign-in-for-the-website-and-the-extension.md)):
- every page of the site asks the extension how it stands (`modules/extension`, `cloud/website.ts`), at the id a page of Xomoni named (`#ext=`), else at a store's fixed id (`STORE_EXTENSION_IDS` in `@xomoni/bridge`, #302): the best that answers wins;
- the newest action wins: a sign-in on the website signs the extension in with a one-time code, and a sign-out on either side signs out the other;
- a browser without a connection is never signed out by the website, so an account stays optional.

The fixed id (#302): the manifest's `key` is the Chrome Web Store item's public key, so a zip install and the store's copy share one id. It is set together with the Chrome id in `STORE_EXTENSION_IDS`, and `tests/manifest-key.test.ts` checks that they agree ([ADR-0024](adr/0024-connect-a-browser-with-one-click.md), [RELEASING](RELEASING.md#the-fixed-id-the-chrome-web-stores-key-302)).

Xomoni is installed from the browsers' stores once they list it, and from the zip otherwise ([ADR-0034](adr/0034-distribution-through-the-browsers-stores.md), #304):
- the listings' addresses are code in each app (`apps/web/src/shared/config/store-listings.ts`, `apps/extension/src/shared/store-listings.ts`), empty until published, each checked as an https page on its store's own host, and kept equal by a test;
- `/install` shows the store's button for the visitor's browser (the Chrome Web Store for Chrome, Brave and other Chromium browsers; Edge Add-ons for Edge), with the zip's guide under *Advanced: install from a zip*;
- a zip install (`chrome.management.getSelf` says `development`, with no permission) gets a card on Home with the steps to the store's Xomoni: *Export everything*, remove this copy, install from the store, import. Xomoni never removes itself, and the data moves only in the file (ADR-0032).

## 6. Data

- **Schema:** [`supabase/migrations`](../supabase/migrations). The tables `devices` and `jobs`, and the daily numbers (below), all owned by `auth.users` with `on delete cascade`, plus `delete_account()`, which needs a sign-in within the last 10 minutes (read from the JWT's `amr` claim), so a stolen session can't delete the account. Each account connects at most 10 devices, and each device keeps its newest 1,000 jobs (older ones are removed). `jobs.risk_level` carries the X account's risk-ladder level (0–4) as a number only, never X's reason or notice text.
- **Pairing** ([ADR-0018](adr/0018-pair-the-extension-with-a-one-time-code.md), [ADR-0024](adr/0024-connect-a-browser-with-one-click.md)): `create_pairing_code()` (signed-in person) makes a one-time code. On `/connect`, xomoni.com hands it to the extension that asked for it with a nonce, through `externally_connectable` (only `https://xomoni.com/*`). It can also be typed. Either way, the extension, with no session, trades it with `pair_device()` for a device token and then calls only `device_report()` (heartbeat and up to 50 job summaries; it answers with the newest release from `extension_releases`, #151) and `unpair_device()`. Codes and tokens are stored as SHA-256 hashes in `device_pairings` and `device_tokens`, which have Row Level Security on and no policies.
- **Row Level Security** on every table: a user reads and writes only their own rows; a job must belong to one of the user's devices. `anon` has no access. Nothing in `public` is exposed by default: every grant is made by name, `authenticated` has only select, insert, update and delete on `devices` and `jobs`, and a pgTAP test checks the whole schema (#149). A job's reason is never stored (a check keeps it empty), and a device token stops working after 90 days without a report.
- **Realtime:** each dashboard listens on a private channel, `dashboard:<user id>`, which a policy on `realtime.messages` lets only its owner join. A trigger on `devices` and `jobs` broadcasts each change there (`dashboard_broadcast`, #149), and nowhere else. The tables are not in the `supabase_realtime` publication, so no subscriber hears Postgres changes of them, deletions included.
- **Daily numbers** ([ADR-0026](adr/0026-daily-numbers-in-the-cloud.md), #250): `daily_stats` holds one row of counts per X account per day, with only the columns the ADR lists, and `daily_stats_choices` one flag per account, off by default. The extension writes rows only through `device_report_stats(token, rows)`, which refuses them while the flag is off, refuses any other field (so no text or id can travel), any value outside 0 to 10⁹ and any day outside the last 400; it learns the flag from its heartbeat (`device_report` answers `stats`). The flag is set by `set_daily_stats(enabled)` on the website or `device_set_daily_stats(token, enabled)` in the extension; turning it off deletes every row in the same call. The owner reads their rows; nobody writes the tables directly.
- **Weekly email** ([ADR-0031](adr/0031-weekly-email-of-the-daily-numbers.md), #257): `weekly_emails` holds each person's choice (off by default) and a random stop token the website never reads. `set_weekly_email(enabled)` turns it on only while the daily numbers are on, and turning those off turns it off. `stop_weekly_email(token)` stops it from the email's link with no sign-in (`/weekly-email/stop`, and `POST /api/weekly-email/stop` for a mail app's one-click *Unsubscribe*, RFC 8058). On Mondays at 07:00 UTC, `pg_cron` runs `send_weekly_emails()`, which only the database's owner may call. It builds each email from the week's counts (`weekly_email_content`) and hands it to Resend's API with `pg_net`, using the `resend_api_key` secret in Supabase Vault. Without that secret it sends nothing; each person gets at most one email in six days.
- **Health alert** ([ADR-0047](adr/0047-an-email-when-x-warns-an-account.md), #407): `health_alerts` holds each person's choice (off by default) and a random stop token the website never reads; `health_alert_status()` tells the website the choice and whether the Resend key is set up, nothing else. For people who asked only, a trigger on `jobs` keeps each X account's level, the highest its jobs reported in the last day (`health_alert_levels`), and queues an alert (`health_alert_queue`: the handle and the level) when it rises to Retreat (2) or above, once per rise. Every five minutes `pg_cron` runs `send_health_alerts()`, which only the database's owner may call: it deletes alerts a week after they were sent or dropped and the levels of an account with no job left, drops what no longer needs telling (turned off, rested back below Retreat, a day old), then claims each person's waiting alerts (`for update … skip locked`) and sends one email through Resend with `pg_net` and the same Vault key, at most one in six hours and ten accounts, keeping the request's id. Without the key it sends nothing. Turning the alert off, or `stop_health_alert(token)` from the email's link (`/health-alert/stop`, and `POST /api/health-alert/stop` for one-click *Unsubscribe*), deletes the levels and drops what waits. Nobody reads the levels or the queue through the Data API.
- **Payments** ([ADR-0042](adr/0042-payments-and-entitlements-with-polar.md), #420): `entitlements` holds one row per account: the plan (`free`, `plus`, `pro`), its status, its source (a subscription or a one-time pass), `valid_until`, `cancel_at_period_end`, `founding`, Polar's customer and subscription ids, and the time of the event it came from. A paid plan always has an end. `billing_events` keeps one row per webhook delivery (its id, type, arrival and result: `applied`, `stale` or `ignored`), never its body, and `billing_settings` one switch, `live`, off until the maintainer opens sales; anyone may read it through `billing_live()`, for `/pricing`, and only the service role (besides the database's owner) may turn it (#422). No column holds an email, a name, a card or X content. Only `apply_billing_event(…)` writes, and only `service_role` may run it: a webhook id seen before is `ignored`, an event older than the row is `stale`, an event from the future is refused. `entitlement_of` gives the plan that counts now: Free without a row, once revoked, or once `valid_until` has passed. The owner reads their row (at `aal2` with an authenticator app) and `my_entitlement()`; nobody else reads or writes any of the three. `device_report` also answers `entitlement` (that plan, its status and `valid_until`) and `billing_live`, for the device's own account only. Deleting the account deletes the row.
- **The product document** ([ADR-0048](adr/0048-a-private-product-document-for-super-admins.md), [ADR-0049](adr/0049-a-public-product-document-in-persian-and-english.md), #514, #529): `product_documents` holds one row per version, append-only, under the slugs `product` (Persian) and `product-en` (English). Only a super-admin (`app_admins`, `is_superadmin()`) reads or adds rows, at `aal2` with an authenticator app. `product_document_publications` lists the slugs whose newest version is public. Nobody reads or changes that list through the Data API; the maintainer unpublishes a slug by deleting its row with SQL. `public_product_document(p_slug)` (security definer, executable by `anon` and `authenticated`) returns the newest version of a published slug and nothing else.
- **The brand book** ([ADR-0050](adr/0050-brand-data-on-xomonis-server.md), [ADR-0051](adr/0051-a-trained-domain-only-brand-ai.md), [ADR-0052](adr/0052-non-clinical-psychometrics.md), #539): 15 tables from one migration, with only what the person types on xomoni.com and what Xomoni makes from it, never X content.
  - The brand AI's private content: `brand_instruments`, `brand_kb_entries` (with a generated full-text `fts` and a GIN index) and `brand_prompts`, one row per version, one version of each instrument and prompt active. Seeded from a private repository by `tooling/brand-seed.mjs`; an instrument's version that people have taken is frozen. They have Row Level Security and no policy. Signed-in people read them only through `brand_active_instruments()`, `brand_instrument(key)` (without the scoring key), `brand_kb_search(query, tags, max_entries)` and `brand_prompt(key)`. Since #616, `brand_instruments.schema_version` is 1 for the four first tests and 2 for the five tests in contract v2 (kind `parts`), whose frame `brand_valid_instrument_v2` checks; the first contract's readers serve only its tests, and the five have their own (#617): `brand_tests_v2()`, `brand_my_test_v2(key)` (the test without its scoring key or norms, `brand_public_instrument_v2`, with the person's latest take), `brand_start_test_v2(key)`, `brand_complete_test_v2(id)` and `brand_continue_advanced(id)` (when `brand_advanced_access` says `active`: everyone until the payment task, #620); `brand_test_sessions.level` is basic or advanced, and the answers' trigger checks a v2 answer against its kind, the level and the gated section's opt-in ([ADR-0060](adr/0060-five-tests-basic-as-a-part-of-advanced.md)).
  - A person's own: `brand_profiles` (goal, role, career stage, stage, consent and its version), `brand_test_sessions`, `brand_test_answers`, `brand_test_results`, `brand_interview_turns`, `brand_analyses`, `brand_books`, `brand_book_versions`, `brand_book_sections_jobs`, `brand_coach_messages`, `brand_events` and `brand_ai_usage` (never a prompt or an answer). Each person reads only their own rows, and the account's deletion deletes them.
  - A person writes directly only what they type, by column grants: their goal, role and career stage, answers to a test in progress (each checked against its question by the trigger `brand_check_answer`), interview and coach messages, and their book's title. Everything Xomoni makes, every history and every counter is written by security-definer functions that check the caller, the shape and the limits: `brand_start` (with the consent), `brand_start_test`, `brand_complete_test` (scored in the database by `brand_score_session`, so the scoring key never leaves it), `brand_save_analysis`, `brand_log_ai_usage`, and the book's `brand_queue_book`, `brand_update_section_job`, `brand_finish_book`, `brand_save_book_version` and `brand_restore_book_version`. A section's shape is checked by `brand_valid_section`, the blocks' contract in SQL: since #566 it takes the `typography` block, whose fonts must be among `brand_book_fonts()`, the website's list (`domain/fonts.ts`, pinned to it by `fonts.test.ts` and `brand_book.test.sql`).
  - The stage, one of eight from `signed_up` to `book_edited`, moves only forward: `brand_log_event` records each event in `brand_events` and moves the stage with it, never back. The website reports three events itself (`brand_record_event`); the functions record the rest with their work.
  - `brand_delete_my_data()` deletes all of the caller's brand data and nobody else's; `brand_export_my_data()` returns it as one JSON document (`xomoni-brand-export`, version 1). The account page's *Your brand data* calls them with the person's own session (#547).
  - Other people's view (#619, [ADR-0061](adr/0061-raters-answer-by-link-pseudonymous-released-at-three.md)): `brand_rater_forms` (the form raters answer, seeded privately by `tooling/brand-seed.mjs` from `rater-forms/`), `brand_rater_invites` (a person's links: only each token's SHA-256, a label, the name raters see, a state, 14 days, and `made_seq`, which lists them in the order made) and `brand_rater_responses` (one answer per link, tied to no account). Row Level Security on all three, with no policy and no grant: the person reaches them only through `brand_rater_invite` (10 live links, 30 a day), `brand_rater_overview`, `brand_rater_results` and `brand_rater_revoke`, and anyone holding a link, `anon` included, through `brand_rater_open`, `brand_rater_submit` and `brand_rater_withdraw`. Answers are released to the person only pooled, from three (`brand_rater_aggregate`); the person's delete and export cover them, and `admin_brand_raters` is the super-admin's audited view.
  - The super-admin reads everyone's through `admin_brand_users`, `admin_brand_user`, `admin_brand_answers` (answers only on demand) and `admin_brand_funnel`, gated as `admin_*` is (`is_superadmin()` and `mfa_satisfied()`), each view written to `admin_audit` in the same transaction. The console's users list has each account's stage and last brand activity, and keeps one stage, through `admin_users` itself (#545), which reads `brand_last_activity` (nobody else calls it) and logs each look as `view_brand_users` too; the console shows the rest on an account's page and the funnel on its overview, and names each look in its audit log.
  - The five tests' consents ([ADR-0063](adr/0063-the-five-tests-consents-and-the-support-card.md), #622): `brand_consents`, one row per consent given (the five tests', the mood checks', each opt-in section's), with its version, the age confirmed, and when and why it ended. A person reads their own; `brand_give_consent`, `brand_withdraw_consent` and `brand_my_consents` write and list them. `brand_start_test_v2` and the answers' trigger `brand_check_answer_consent` refuse what a missing consent doesn't cover, and withdrawing deletes what it covered. Export and delete include them, and `admin_brand_answers` withholds every mood, private answer and opt-in section's answer of the five tests.
  - Two-step verification holds: a restrictive policy on each person's table, and `require_second_factor()` in each function.
- **Types:** [`packages/db`](../packages/db/README.md) holds the generated `Database` type. CI regenerates it from the migrations and fails on drift.
- **Two-step verification** ([ADR-0036](adr/0036-two-step-verification-with-an-authenticator-app.md), #173): Supabase Auth keeps each authenticator app (`auth.mfa_factors`: its name, its shared key, when it was added). `public.mfa_satisfied()` is true for a session that gave a code (`aal2`) or an account without a verified app. Restrictive policies add it to `devices`, `jobs`, `daily_stats`, `daily_stats_choices`, `weekly_emails`, `health_alerts`, `entitlements`, the brand book's tables (#539) and the dashboard's Realtime channel. `delete_account()`, `create_pairing_code()`, `set_daily_stats()`, `set_weekly_email()`, `set_health_alert()`, `health_alert_status()` and `my_entitlement()` refuse without it (hint `second_factor_required`). The extension's device-token functions are unchanged.
- **What is never stored:** post text, likes, the inventory, X credentials, X cookies.
- **In the browser, daily numbers** (#249, [ADR-0026](adr/0026-daily-numbers-in-the-cloud.md)): the extension's `daily` table keeps one row of counts per X account per local day, from pages X already showed (the profile's counts, and the rise in the counts of the person's own posts). No request is made to collect them. They reach the cloud only by the person's choice (#250).
- **In the browser, replies to you** (#256, [ADR-0030](adr/0030-replies-to-you-kept-on-the-computer.md)): the extension's `incoming` table keeps replies other people wrote to the person's posts, from the same responses: id, author handle, text (at most 1,000 characters), time and the post it answers. At most 90 days and 5,000 per X account, removed with the account's data, never in a backup (only in the move file below), never sent to a server, never acted on.
- **In the browser, the vault** (#424, [ADR-0043](adr/0043-the-vault-x-files-kept-on-the-computer.md)): X's official files the person chooses, read in and kept in the extension's IndexedDB (Dexie version 8, `shared/vault/`). `vaultImports` is the import ledger: one row per import, with the file's name, size and fingerprint (the sizes and CRCs of a ZIP's directory, or a text file's SHA-256), the period it covers, the rows read, merged and skipped and the problems met; a known fingerprint writes a `duplicate` row and nothing else. `analyticsPosts` and `analyticsDays` keep X's analytics of each post and day: a merge never lowers a post's count, and for a day the newer import wins. `accountEvents` is the account's timeline, in Xomoni's words or the person's notes (at most 500 characters), read together with the risk ladder's events. `labelMonths` (Dexie version 9, #428) keeps X's *Under the hood* report, one row per account and month, a newer file replacing an older one's month; a label new or larger than the month before goes on the timeline (`x_label`, ADR-0045). Every file comes in through one importer (`shared/vault/importer.ts`): a parser per kind of file, every size checked before anything is read, the owner checked before anything is written, then merged batch by batch; X's archive in the Library is its first parser. Every row is checked before it is written, and one bad row writes nothing. A local reminder, at most once a day per account within active hours, says when the archive (30 days) or the analytics export (60) is due for a fresh copy: the dashboard gives it while open, the service worker when X's page is seen while it isn't, with the notifications Xomoni already has and no new permission. The vault has no expiry: it goes with *Delete local data* and with an account's data, and is never sent to a server or acted on.
- **Moving to another Xomoni** (#300, [ADR-0032](adr/0032-move-data-between-xomoni-versions.md)): a fixed id or the store's version is another extension to Chrome, with an empty database. *Export everything* writes every table but `consents` into one file on the computer (`shared/move-file.ts`, `shared/move.ts`):
  - format `xomoni-export`, a version (2 since the vault, #424; a file of version 1 still imports, with the vault empty), the app's version and the time, and a SHA-256 checksum of all of it;
  - the vault's tables, registered in `VAULT_MOVE_TABLES` with their check, cap and merge, so a later vault table keeps the version;
  - only listed `kv` values: never the xomoni.com token or the sign-in state.

  *Import from a file* checks the whole file first: its size, format and version, the checksum, and every record's shape. It then merges in one transaction while holding the runner's lock: the newer copy of each record wins (a post's analytics keep the highest of each number), nothing is deleted, an unfinished job arrives cancelled, and a typed override of the risk ladder isn't taken. Nothing is sent anywhere.

## 7. Enforced rules

`npm run arch` runs [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) with these rules. Each rule has a `comment` in the config, and `npm run docs:check` fails if a rule is missing here.

| Rule | Prevents |
| --- | --- |
| `no-circular` | Import cycles. |
| `no-unresolvable` | Imports of files or packages that don't exist. |
| `apps-are-independent` | One app importing another; shared code goes in `packages/`. |
| `packages-do-not-import-apps` | Packages depending on apps. |
| `web-domain-is-pure` | Framework, SDK or I/O code in a module's `domain/`. |
| `web-application-depends-on-domain` | Use cases importing adapters or frameworks instead of ports. |
| `web-infrastructure-is-an-adapter` | Adapters reaching into UI, composition roots or routes. |
| `web-ui-has-no-data-access` | Components calling Supabase, adapters or use cases directly. |
| `web-ui-uses-server-actions-only` | Components importing server code other than Server Actions. |
| `web-client-is-browser-only` | The browser composition root pulling in server code. |
| `web-modules-talk-through-public-surface` | A module using another module's internals. |
| `web-routes-are-thin` | Pages and route handlers bypassing a module's `server/` and `ui/`. |
| `web-shared-is-shared` | `shared/` depending on a module or route. |
| `web-supabase-behind-adapters` | The Supabase SDK or database types outside `shared/supabase` and `infrastructure/`. |
| `web-server-code-is-server-only` | A `server/` file without the `server-only` guard. |
| `web-service-role-is-webhook-only` | Any file but billing's two writers of a plan, the webhook's route handler and *Refresh*'s Server Action, using the client that holds Supabase's service-role key (ADR-0042). |
| `ext-shared-is-the-kernel` | `shared/` depending on any other extension area. |
| `ext-engine-is-headless` | The engine importing UI, page scripts or the service worker. |
| `ext-engine-core-uses-ports` | The engine's core importing the Chrome adapters (`worker-tab.ts`, `presence.ts`, `shared/notify.ts`) instead of its ports; ESLint also forbids `chrome` in the core. |
| `ext-content-is-isolated` | The content script importing anything but `shared/`. |
| `ext-inject-is-isolated` | The page-world script importing anything but `shared/`. |
| `ext-background-is-thin` | The service worker importing UI or page scripts. |
| `ext-cloud-is-isolated` | The status reporter importing anything but `shared/`; the engine can't import it either (`ext-engine-is-headless`). |
| `ext-update-is-isolated` | The one-click update importing anything but `shared/`; only the dashboard imports it, since the engine, the service worker, the page scripts and `cloud/` may not (ADR-0033). |
| `ext-ui-stays-out-of-the-page` | The dashboard importing content, inject or background code. |
| `ext-dev-is-not-shipped` | Product code importing the demo-data preview. |

## Documentation rules

Documentation is part of the definition of done and is checked mechanically ([ADR-0009](adr/0009-documentation-is-a-merge-gate.md)):

| What | Rule | Checked by |
| --- | --- | --- |
| Code | Every exported function, class, interface, type, enum and constant has a TSDoc comment with a real description. Next.js special exports (`metadata`, `config`…) are exempt. | ESLint `jsdoc/require-jsdoc`, `jsdoc/require-description` (`npm run lint`) |
| Units | Every app, package, website module, extension area and `supabase/` has a `README.md` with a title and content. | `npm run docs:check` |
| Architecture | This document names every unit and every dependency rule. | `npm run docs:check` |
| Decisions | Every ADR is numbered without gaps, has Status, Date, Context, Decision and Consequences, and is listed in the [index](adr/README.md). | `npm run docs:check` |
| Links | Relative links in Markdown resolve to files in the repository. | `npm run docs:check` |
| Configuration | Every environment variable the website reads is documented in `apps/web/.env.example`. | `npm run docs:check` |
| Database | Every migration starts with a comment that says what it changes and why. | `npm run docs:check` |
| Docs by kind | Only the living documents listed in `tooling/docs-layout-lib.mjs` sit at the root of `docs/`; dated reports, reviews and plans go in `docs/reports/<yyyy-mm>/`; [the map](README.md) links every living document and every folder ([ADR-0041](adr/0041-docs-sorted-by-kind-with-one-map.md)). | `npm run docs:check` |

Write doc comments for the next maintainer: say what the thing is for and anything non-obvious (units, side effects, X behavior, safety constraints). Don't restate the name or the types.

## 8. Quality gates

Nothing reaches `main` without passing the same checks twice: on the developer's machine and in CI. Nothing is released without two more gates: the release candidate and the release itself. [Quality gates](QUALITY-GATES.md) lists every rule and what enforces it ([ADR-0037](adr/0037-one-written-gate-for-every-merge-and-release.md)).

```mermaid
flowchart LR
  edit["Change"] --> push["git push"]
  push -- ".githooks/pre-push" --> verify["npm run verify:changed<br/>the changed files: format · lint + code docs ·<br/>types · related unit tests<br/>always: architecture · docs · README ·<br/>test presence · user scenarios"]
  verify -- pass --> gh["GitHub pull request"]
  gh --> ci["CI: the full verify + builds · database · build-site · e2e · e2e-edge"]
  ci -- "all green" --> main["merge to main<br/>(branch protected)"]
  main --> vercel["Vercel deploys xomoni.com"]
  main -. "every night, 02:23 UTC" .-> nightly["Nightly: CI + npm audit<br/>one issue while red"]
```

- **Pre-push hook:** `npm install` points git at [`.githooks`](../.githooks/pre-push), whose `pre-push` runs [`tooling/verify.mjs`](../tooling/verify.mjs) `--changed`: the fast mode, scoped to the files changed since `origin/main` ([`tooling/verify-changed-lib.mjs`](../tooling/verify-changed-lib.mjs), [local and CI checks](TESTING.md#local-and-ci-checks)). `npm run verify`, and `XOMONI_FULL_VERIFY=1 git push`, run the full suite. `git push --no-verify` skips the hook, but CI's `verify` runs the full suite, in parts side by side (`npm run verify -- --group <part>`, [`tooling/verify-suite-lib.mjs`](../tooling/verify-suite-lib.mjs)), and `main` only accepts green pull requests.
- **CI** ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)): `verify` and the extension's production builds; `build-site`, the website's production build, once for every website shard (#590); `database` (fresh migrations, schema lint, Row Level Security tests, generated-types drift); `e2e` (the website's flows in a real browser against a local Supabase, with emails read from Mailpit, and the built extension in a real browser on synthetic x.com fixtures with no network, [ADR-0040](adr/0040-test-the-extension-against-recorded-x-fixtures.md); axe checks both for serious accessibility violations); `e2e-edge`, the same in Microsoft Edge (#342), required since 2026-11-21. Each of `e2e` and `e2e-edge` is a gate that passes only when all its parts passed, each part on a runner of its own: the website's tests in shards, each with a Supabase of its own, and the extension's in shards (#412). A first job, `changes` ([`tooling/ci-changes.mjs`](../tooling/ci-changes.mjs)), picks the parts: a pull request runs only the spec files its changes can affect, by the import graph of `apps/web` and the pages each spec file visits ([`tooling/e2e-affected-lib.mjs`](../tooling/e2e-affected-lib.mjs), #664), in parts sized to them and in Chromium only, and what the graph can't place runs its suite whole; a push to `main`, the nightly run and a release run everything in both browsers ([ADR-0055](adr/0055-faster-ci-changed-areas-edge-on-main-merge-queue.md)).
- **Branch protection on `main`:** pull request required, CI must pass, linear history, no force pushes, no bypass. The gate's own files have a code owner ([`CODEOWNERS`](../.github/CODEOWNERS)).
- **Releases** ([`release.yml`](../.github/workflows/release.yml)): a version tag runs the full CI again on the tagged commit (it calls `ci.yml`) and checks the version's release issue ([`tooling/check-release-issue.mjs`](../tooling/check-release-issue.mjs)). Then it audits the dependencies, builds the extension's zip, and the store build without the one-click updater, and publishes both on GitHub Releases once the maintainer approves. Last, it comments the release on its issue and closes it (#340), then calls the check after the release (#343). A manual run of [`store.yml`](../.github/workflows/store.yml) sends that release's store build to the Chrome Web Store and Edge Add-ons, with the store keys only in the `stores` environment ([releasing](RELEASING.md#chrome-web-store-and-edge-add-ons)).
- **Pull request policy** ([`pr-policy.yml`](../.github/workflows/pr-policy.yml)): `pr-policy` ([`tooling/check-pr.mjs`](../tooling/check-pr.mjs)) checks that the description links its task, that a user-facing change brings a changelog line and its scenarios, and that each exemption label has a written reason; `dependency-review` fails on a new dependency with a high or critical vulnerability. Both are required checks on `main` (#346); in a merge queue, should one be turned on, both are skipped, which counts as passed (ADR-0055). [Contributing](../CONTRIBUTING.md#pull-request-checks) lists what each one wants.
- **Every night and after each release** (#343): [`nightly.yml`](../.github/workflows/nightly.yml) runs the full CI and `npm audit` on `main` and keeps one *Nightly run failing* issue open while they fail ([`tooling/nightly-report.mjs`](../tooling/nightly-report.mjs)). [`release-check.yml`](../.github/workflows/release-check.yml), which the release calls once it has published, downloads the release as people get it, checks its checksums, the provenance of each zip and `releases/latest`, and comments the result on the release issue ([`tooling/check-published-release.mjs`](../tooling/check-published-release.mjs)). Only their report jobs can write, to issues only ([quality gates](QUALITY-GATES.md#every-night-and-after-each-release)).
- **The algorithm digest** (#430, [ADR-0046](adr/0046-a-public-digest-of-xs-open-ranking-code.md)): on the 20th of each month, [`algorithm-digest.yml`](../.github/workflows/algorithm-digest.yml) reads X's public repository `xai-org/x-algorithm` through GitHub's REST API and, when something changed since the last digest, opens a pull request with a draft in `apps/web/src/modules/algorithm/data/` ([`tooling/algorithm-digest.mjs`](../tooling/algorithm-digest.mjs)): the commit range, the areas it touched and the parameters that changed, as cleaned text. It never publishes: a maintainer writes the summary and sets it `published`. Its one job can write only to its branch and pull request, and runs no npm code.

The workflows, in [`.github/workflows`](../.github/workflows):

| Workflow | Runs | Jobs |
| --- | --- | --- |
| [`ci.yml`](../.github/workflows/ci.yml) | Every pull request and push to `main` (and a merge queue's entries, should one be turned on); called by `release.yml` and `nightly.yml` | `verify` (`npm run verify`: the checks, the extension's builds and release dry runs, the unit tests, the website's build, in four parts side by side behind one gate, #662), `database`, `changes` (which browser tests run, ADR-0055), `build-site` (the website built once for the browser tests, #590), `e2e`, and `e2e-edge` (Edge, #342); the path from a commit to xomoni.com and its time budget are in [DELIVERY.md](DELIVERY.md) |
| [`pr-policy.yml`](../.github/workflows/pr-policy.yml) | Every pull request, again when its description or labels change; a merge queue, where both are skipped | `pr-policy`, `dependency-review` |
| [`release.yml`](../.github/workflows/release.yml) | A `vX.Y.Z` tag | `ci`, `readiness`, `build`, `publish` (the `release` environment), `after-release` |
| [`release-check.yml`](../.github/workflows/release-check.yml) | Called by `release.yml`; by hand, with a tag; a release a person publishes | `check` (read-only), `report` (issues only) |
| [`nightly.yml`](../.github/workflows/nightly.yml) | Every day at 02:23 UTC; by hand | `ci`, `audit`, `report` (issues only) |
| [`store.yml`](../.github/workflows/store.yml) | By hand, from `main` | `release`, `chrome` and `edge` (the `stores` environment) |
| [`algorithm-digest.yml`](../.github/workflows/algorithm-digest.yml) | The 20th of each month at 06:17 UTC; by hand, with a month and a commit range | `draft` (its branch and pull request only) |

## 9. Changing the architecture

1. Write an ADR (copy [`docs/adr/template.md`](adr/template.md)) and add it to the index.
2. Update the rules in `.dependency-cruiser.cjs` and the tables in this document in the same pull request.
3. A new website module: create `src/modules/<name>/` with the layers it needs and a `README.md`, then add it to the layout table above.
4. Run `npm run verify`.
