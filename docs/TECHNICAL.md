# Xomoni technical documentation

The technical handbook of Xomoni for developers: what each layer is built with, how the layers fit together, how a change is tested, checked, merged, released and deployed, and what you must know before you touch each part. It is the one document to read first; it links the detailed documents instead of repeating them.

- **Who it is for:** a developer, human or AI, joining the project or changing a part they don't know yet.
- **How it relates to the other docs:** [ARCHITECTURE.md](ARCHITECTURE.md) holds the rules and their enforcement, [QUALITY-GATES.md](QUALITY-GATES.md) the definition of done, [TESTING.md](TESTING.md) the tests each change needs, [PLAYBOOK.md](PLAYBOOK.md) the safety rules toward X, [RELEASING.md](RELEASING.md) the release steps, and the [ADRs](adr/README.md) the reasons. This document is the map across all of them. Where they disagree, the code wins, then the ADRs, then the reference documents.
- **Where you read it:** in the repository at `docs/TECHNICAL.md`, and in the super-admin console at `/product/technical-doc` (*Technical doc* in the sidebar), which draws this same file.
- **Keeping it current:** a pull request that changes the stack, a layer, a workflow or a deployment step updates the matching section here, then runs `npm run technical-doc` so the console's copy follows (a test fails until it does).

> **Snapshot:** written on 2026-12-11 from `main` at `1a5f754` (extension 0.6.0, 38 database migrations, 63 ADRs). Numbers that change often (counts of files, tests, migrations) are given as of that day.

## 1. Xomoni in one page

**What it is.** Xomoni is a personal-branding service: it designs a person's brand with them (a set of tests, an AI interview and analyses), gives them an editable brand book, and helps them live it on LinkedIn and X. Its tools for X run today: a browser extension that reviews and cleans up a person's own X account by driving X's own web page at a human pace, with a vault of their X files and analyses of their reach. The website, xomoni.com, is the product's front door, the brand book's home and a view-only dashboard of the extension.

**The parts.**

| Part | What it is | Built with | Runs on |
| --- | --- | --- | --- |
| Website (`apps/web`) | xomoni.com: landing and service pages, sign-in, the brand book and tests, the dashboard, billing, the super-admin console | Next.js 16 (App Router, Cache Components), React 19, Fluent UI v9, TypeScript | Vercel |
| Extension (`apps/extension`) | The only part that acts on X: cleanups, scans, watch, archive, vault, reach | Chrome Manifest V3, React 19, Fluent UI v9, Dexie (IndexedDB), Vite + esbuild | The person's Chrome, Edge or other Chromium browser |
| Shared packages (`packages/*`) | Contracts both apps use: the website↔extension bridge, the consent text, plans and entitlements, the Fluent theme, the database types | TypeScript, 100% coverage | Bundled into each app |
| Backend (`supabase/`) | Accounts, devices and job status, the brand book's data, billing state, emails, the admin console's data | Supabase: Postgres 17 with Row Level Security, Auth, Realtime, Vault, pg_cron, pg_net | Supabase cloud (us-east-1) |
| Server code | Server Actions, route handlers, the billing webhook, the brand AI gateway | Next.js server runtime | Vercel functions |

There is no separate API server. The website's own server code (Server Actions and route handlers in Next.js) and Postgres functions called through Supabase's Data API are the backend; see [§6](#6-backend-supabase).

**The system.**

```text
                         ┌──────────────────────────────┐
   person ──────────────▶│ xomoni.com  (Next.js, Vercel)│──── Polar (payments, signed webhook)
     │                   │  pages · Server Actions ·    │──── Z.ai (brand AI, server only)
     │                   │  route handlers · proxy.ts   │──── Cloudflare Turnstile (captcha widget)
     │                   └──────┬───────────────▲───────┘
     │      same browser:       │ auth, RPC,    │ Realtime
     │      externally_         │ reads         │ (private channel)
     │      connectable         ▼               │
     │      (@xomoni/bridge) ┌──────────────────┴───────────┐
     │          ▲            │ Supabase                     │──── Google (OAuth)
     │          │            │  Auth · Postgres + RLS ·     │──── Resend (SMTP, emails via pg_net)
     ▼          │            │  Realtime · Vault · pg_cron  │
 ┌──────────────┴─────┐      └──────────────▲───────────────┘
 │ Xomoni extension   │  job status only,   │
 │ (Chrome MV3)       │──────────────────────┘  device token, plain fetch to PostgREST RPCs
 │ dashboard · engine │
 │ service worker     │──── GitHub Releases (signed zip, one-click update of a zip install)
 │ content scripts    │
 └─────────┬──────────┘
           │ clicks X's own buttons in a normal tab, reads X's own responses
           ▼
       x.com (untrusted)
```

**The principles that shape every layer** (each is an ADR and is enforced by code or tests):

1. **The person stays in control.** Only the extension, on the person's computer, acts on X. The website shows status; it can't start, steer or approve work on X ([ADR-0006](adr/0006-website-is-view-only.md)).
2. **Work within X's protections, never around them.** Drive X's own UI at a human pace, at most one fifth of every limit X publishes, and stop when X pushes back. No forged headers, captcha solving, cookies, proxies or evasion ([ADR-0002](adr/0002-drive-x-ui-not-the-api.md), [ADR-0003](adr/0003-no-credentials-no-evasion.md), [ADR-0012](adr/0012-one-fifth-of-every-x-limit.md)).
3. **X data stays in the browser.** Post text, likes and the inventory never leave the extension; the cloud stores job status and counts only ([ADR-0004](adr/0004-x-data-stays-local.md)). The brand book's data, which the person types on xomoni.com, is stored on Xomoni's server ([ADR-0050](adr/0050-brand-data-on-xomonis-server.md)).
4. **Boundaries are enforced, not described.** Layer and dependency rules are code (`.dependency-cruiser.cjs`); a forbidden import fails the build ([ADR-0015](adr/0015-architecture-styles-principles-and-patterns.md)).
5. **Undocumented or untested code doesn't merge.** Every export has a doc comment, every unit a README, every source file a test, every user-facing task 20 browser-tested scenarios ([ADR-0009](adr/0009-documentation-is-a-merge-gate.md), [ADR-0017](adr/0017-test-standard.md), [ADR-0038](adr/0038-user-scenarios-for-every-user-facing-task.md)).

## 2. Technology stack at a glance

| Area | Technology | Version | Notes |
| --- | --- | --- | --- |
| Language | TypeScript | ~6.0.3 | `strict` plus `noUncheckedIndexedAccess` and friends, type-aware lint ([ADR-0016](adr/0016-strict-typescript-and-type-aware-lint.md)) |
| Runtime | Node.js | ≥ 20.19 (CI uses 22) | ES modules everywhere (`"type": "module"`) |
| Monorepo | npm workspaces | npm | `apps/*`, `packages/*` ([ADR-0007](adr/0007-npm-workspaces-monorepo.md)) |
| Web framework | Next.js | 16.4.6 | App Router, Cache Components, `proxy.ts`, Server Actions, typed routes (`next typegen`) |
| UI library | React | 19.3 | Both apps |
| Component library | Fluent UI React v9 | 9.75 (`@fluentui/react-components`), icons 2.0.346 | Both apps ([ADR-0019](adr/0019-fluent-ui-everywhere.md)); styles with Griffel `makeStyles` |
| Tables | TanStack Table | 8.21 | The console's users table |
| Validation | Zod | 4.6 | Website domain rules |
| Supabase clients | `@supabase/supabase-js`, `@supabase/ssr` | 2.119, 0.12.7 | Website only; the extension uses plain `fetch` |
| Captcha | Cloudflare Turnstile (`@marsidev/react-turnstile`) | 1.6.3 | Auth forms |
| Extension platform | Chrome Manifest V3 | minimum Chrome 116 | Service worker, content scripts, `externally_connectable` |
| Extension build | Vite (rolldown) + esbuild | 8.3.8, 0.28.2 | Vite builds the dashboard and service worker, esbuild the content-script IIFEs |
| Browser storage | Dexie | 4.4.7 (+ `dexie-react-hooks` 4.4.0) | IndexedDB database `xomoni`, schema version 9 |
| Database | PostgreSQL (Supabase) | 17 | RLS on every table, security-definer functions as the API |
| Auth | Supabase Auth (GoTrue) | — | Email + password, Google OAuth, TOTP two-step verification |
| Realtime | Supabase Realtime | — | Private broadcast channel per user |
| Jobs and HTTP from SQL | `pg_cron`, `pg_net`, Supabase Vault | — | Weekly email, health alerts |
| Payments | Polar | API + signed webhooks | [ADR-0042](adr/0042-payments-and-entitlements-with-polar.md) |
| AI | Z.ai (OpenAI-compatible API) | — | The brand AI, called from the server only ([ADR-0051](adr/0051-a-trained-domain-only-brand-ai.md)) |
| Email | Resend | SMTP (Auth) and HTTP API (from Postgres) | Domain xomoni.com |
| Unit tests | Vitest + V8 coverage, happy-dom, Testing Library, fake-indexeddb | 5.1, 21.0, 16.3, 6.2 | Per workspace |
| Browser tests | Playwright + axe-core | 1.65, 4.14 | Website, extension, release smoke |
| Database tests | pgTAP via `supabase test db` | — | 29 files, about 1,250 assertions |
| Tooling tests | `node:test` | Node built-in | `tooling/*.test.mjs` |
| Lint and format | ESLint (flat config, `strictTypeChecked`), Prettier | 10.15, 3.10 | No inline disables allowed |
| Architecture checks | dependency-cruiser | 18.8 | 26 rules |
| CI/CD | GitHub Actions, Vercel Git integration, Supabase CLI | CLI 2.116.0 in CI | Actions pinned to commit SHAs |
| Hosting | Vercel (website), Supabase (backend), Cloudflare (DNS), GitHub Releases (extension zips) | — | Chrome Web Store and Edge Add-ons are prepared, not yet submitted |

## 3. The repository

### 3.1 Layout

```text
xomoni/
├── apps/
│   ├── web/                  xomoni.com (Next.js)
│   │   ├── src/app/          routes only: pages, layouts, route handlers (thin)
│   │   ├── src/modules/      feature modules, hexagonal layers (§4.3)
│   │   ├── src/shared/       site config, Supabase clients, shared UI
│   │   ├── src/proxy.ts      the request gate (Next 16's middleware)
│   │   ├── e2e/              Playwright: website, extension (e2e/extension), release smoke
│   │   └── test/             Vitest setup, fakes, fixtures
│   └── extension/            the Chrome extension
│       ├── src/{background,content,inject,engine,shared,cloud,update,ui,dev}
│       ├── public/           manifest.json, icons
│       ├── scripts/          content-script build, icons, store images
│       └── tests/            Vitest
├── packages/
│   ├── bridge/               website ↔ extension messages and fixed ids
│   ├── consent/              the informed-consent text
│   ├── db/                   generated database types
│   ├── entitlements/         plans, paid features, hasPlan()
│   ├── fluent-theme/         Xomoni's Fluent themes (the site's Sky material ones at /sky)
│   └── sky-material/         Sky material's tokens, CSS and icons
├── supabase/                 config.toml, migrations/, templates/, tests/database/
├── tooling/                  repository checks, verify, release, store, seeds, generators
├── docs/                     this document, architecture, ADRs, playbook, scenarios, reports
├── .github/                  workflows, CODEOWNERS, dependabot, templates
└── .githooks/pre-push        the local gate
```

Every app, package, website module, extension area and `supabase/` has a `README.md` stating its responsibility, dependencies and rules; `npm run docs:check` fails without one. The full list of units is in [ARCHITECTURE.md §3](ARCHITECTURE.md#3-repository-layout).

### 3.2 Workspaces and their scripts

| Workspace | Name | Key scripts |
| --- | --- | --- |
| `apps/web` | `@xomoni/web` | `dev`, `build`, `start`, `typecheck` (`next typegen && tsc --noEmit`), `test` (Vitest with coverage), `test:e2e`, `test:e2e:extension`, `test:e2e:scale`, `test:e2e:release` |
| `apps/extension` | `@xomoni/extension` (0.6.0) | `build` (`vite build && node scripts/build-content.mjs`), `build:store`, `watch`, `typecheck`, `test`, `icons`, `preview:ui`, `store:images` |
| `packages/bridge`, `consent`, `entitlements`, `fluent-theme`, `sky-material` | `@xomoni/*` | `typecheck`, `test` with a 100% coverage threshold |
| `packages/db` | `@xomoni/db` | `gen` (regenerates the types from the local database), `typecheck` |

Root scripts (run from the repository root):

| Script | What it does |
| --- | --- |
| `npm run verify` | The full local gate, all CI's `verify` runs, the website's build included; `-- --group <part>` runs one of CI's parts ([§11.2](#112-the-local-gate)) |
| `npm run verify:changed` | The fast gate the pre-push hook runs: only what the changed files can break |
| `npm run lint` / `format` / `format:check` | ESLint with `--max-warnings=0`; Prettier write / check |
| `npm run typecheck` / `test` / `build` | Each workspace's script |
| `npm run arch` | dependency-cruiser's layer and boundary rules |
| `npm run docs:check` | The documentation gate (READMEs, ADRs, links, env vars, migration headers, docs layout) |
| `npm run readme` / `readme:check` | Writes / checks both READMEs' generated blocks from `docs/features.json` |
| `npm run tests:check` | Every source file is imported by at least one test |
| `npm run scenarios:check` | The user-scenario files and their linked Playwright tests |
| `npm run sky:check` | Sky material's banned defaults (fonts, glass, pills, stock radii) in the website's styles, against `tooling/sky-defaults-baseline.json` |
| `npm run test:tooling` | `node --test 'tooling/*.test.mjs'` |
| `npm run remote-code:check` | Builds the extension and fails on any remotely hosted or string-evaluated code |
| `npm run release:dry-run` | `release.mjs check` and `package` on the extension's build: versions agree, the changelog has the section, the zips package |
| `npm run store:dry-run` | Builds the store build, checks it for remote code, packages it beside the zips, then rebuilds the default build into `apps/extension/dist` |
| `npm run technical-doc` | Writes this document into the console's copy (`apps/web/src/modules/admin/server/technical-doc-source.ts`) |

### 3.3 Generated files: never edit by hand

| File | Generated by | Checked by |
| --- | --- | --- |
| `packages/db/src/database.types.ts` | `npm run gen -w @xomoni/db` (Supabase CLI against the local database) | CI's `database` job fails on drift |
| The blocks between `BEGIN GENERATED` / `END GENERATED` in `README.md` and `README.fa.md` | `npm run readme` from `docs/features.json` and `CHANGELOG.md` | `npm run readme:check` |
| `tooling/e2e-durations.json` | `gh run view <run id> --log \| node tooling/e2e-durations.mjs`, from a run on `main` that ran every part, when the shards drift apart | `tooling/e2e-shards.test.mjs` (most spec files have a duration; every part has a file) |
| `apps/web/src/modules/landing/domain/hero-traveller-art.ts` | `node tooling/hero-traveller.mjs` | `tooling/hero-traveller.test.mjs` |
| Icons, `apps/web/public/omoni.svg`, `apps/web/public/brand-kit/*` | `npm run icons -w @xomoni/extension` (`apps/extension/scripts/icon.mjs`) | `tooling/brand.test.mjs` |
| `apps/web/src/modules/admin/server/technical-doc-source.ts` | `npm run technical-doc` from this file | `tooling/technical-doc.test.mjs` and a unit test |
| `apps/web/src/modules/algorithm/data/*` (drafts) | The monthly `algorithm-digest.yml` workflow | Strict parse at build time |

## 4. Frontend: the website (`apps/web`)

### 4.1 Framework and runtime

xomoni.com is a **Next.js 16.4.6** application on the **App Router**, with **React 19.3**, written in TypeScript and deployed on **Vercel**. Its UI is built with **Fluent UI React v9** (Microsoft's design system) styled through Griffel's `makeStyles` and Fluent's design tokens; the painted home page is the one exception (§4.8).

> **Next.js 16 is newer than most training data and most tutorials.** Read [`apps/web/AGENTS.md`](../apps/web/AGENTS.md) and the guides in `node_modules/next/dist/docs/` (at the monorepo root) before using an API. The block in `AGENTS.md` is written by `next dev`; commit it rather than delete it.

The Next.js features in use, and what each means here:

| Feature | Where | What to know |
| --- | --- | --- |
| **Cache Components** (`cacheComponents: true`) and `partialPrefetching: true` | `next.config.ts` | Pages are prerendered as static shells; anything that reads the request (cookies, headers, `params`, the session) must sit inside `<Suspense>`. Signed-in pages are an outer shell plus an inner async component. There is no `'use cache'`, `cacheLife` or `cacheTag` in the code. |
| **`src/proxy.ts`** | the request gate | Next 16's replacement for `middleware.ts` (`export function proxy` plus `config.matcher`). It refreshes the session and answers gated paths before a page renders (§4.5). |
| **Server Actions** | 4 `'use server'` files: `auth/server/actions.ts`, `billing/server/actions.ts`, `admin/server/actions.ts`, `brand/server/actions.ts` (about 30 actions) | Every action re-checks the session; Next adds its own Origin check. |
| **Route handlers** | `src/app/**/route.ts` | Thin: each delegates to a module's `server/` function (table in §4.2). |
| **Parallel and intercepting routes** | `src/app/@auth/(.)login`, `(.)signup`, `(.)forgot-password`, `(.)login/two-factor` | Sign-in and sign-up open as a window over the current page when the client router goes there; the same addresses opened directly are pages of their own ([ADR-0059](adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)). |
| **`ensureStatic = 'navigation'`** | `/algorithm`, `/algorithm/[month]`, `/services/[service]` | The page is built ahead, so a missing one is a real 404. |
| **`instant = false`** | dynamic-id pages (brand tests, analyses, book versions, `/product/users/[id]`, `/rate/[token]`) | The page may block instead of prerendering a shell, because the root layout reads the address outside Suspense. |
| **Typed routes** (`next typegen`) | `npm run typecheck` | Generates `LayoutProps<'/…'>` and route types into `.next/types`; `typecheck` is `next typegen && tsc --noEmit`. |
| **`next/font`** | layouts and modules | Fonts are fetched at build time and served from the site's own origin; no browser asks a font service. |
| **`instrumentation-client.ts`** | `src/` | Installs the Trusted Types policy before hydration. There is no server `instrumentation.ts`. |
| React 19 APIs | throughout | `useActionState`, `useTransition`, `useSyncExternalStore`, `<Activity>` (Next keeps routes you left as hidden `Activity`), `useServerInsertedHTML` for Griffel's SSR styles. |

Other libraries: Zod 4 for input rules (with `z.config({ jitless: true })`, because the CSP refuses the `new Function` probe Zod would make), TanStack Table 8 for the console's users table, `@marsidev/react-turnstile` for the captcha, `server-only` to keep server modules out of client bundles.

### 4.2 Routes

Routes in `src/app` are thin: a page composes a module's `server/` and `ui/`; a route handler delegates to a module's `server/` function. Auth: **P** public, **S** signed in (`requireViewer`), **SA** super-admin, **BB** behind the `BRAND_BOOK` switch.

| Path | Purpose | Auth |
| --- | --- | --- |
| `/` | The painted home page (`modules/landing`); static | P |
| `/services`, `/services/[service]` | Services and one landing page per service (Brand book, Footprint, Planning) | P |
| `/install` | The extension's install guide, the store's button per browser | P |
| `/algorithm`, `/algorithm/[month]` | The digest of X's open ranking code, from JSON files in the repository | P |
| `/risks`, `/privacy`, `/terms` | Consent text (`@xomoni/consent`), legal pages | P |
| `/pricing`, `/terms-of-sale`, `/refunds` | Paid plans and their terms; a 404 unless `BILLING_PAGES=1` | P |
| `/welcome`, `/connect` | What the extension opens after install; the one-click connect of a browser ([ADR-0024](adr/0024-connect-a-browser-with-one-click.md)) | P (connect signs in first) |
| `/login`, `/signup`, `/forgot-password` | Sign-in windows (also intercepted as a modal) | Guests only |
| `/login/two-factor` | The authenticator code step | A session that owes a code |
| `/reset-password` | New password after the emailed link | S |
| `/auth/confirm` | Where every emailed link lands; verifies only on the person's click | P |
| `/dashboard`, `/dashboard/[section]` | The dashboard: 14 places (overview, audience, content, engagement, reports, reach, library, comments, cleanup, watch, activity, health, browsers, settings), live over Realtime | S |
| `/account`, `/account/billing` | Email, password, two-step verification, sessions, delete, brand data, consents; billing | S |
| `/journey`, `/start`, `/tests/**`, `/interview`, `/analyses/**`, `/book/**`, `/raters`, `/coach`, `/calendar`, `/content`, `/cloud`, `/channels/**` | The brand book, at the site's top level since #765 (`app/(brand)/`; the old `/brand/**` addresses redirect, 308): Your journey (home after sign-in), start, tests (v1 and the five tests v2), interview, analyses, book (edit, print, versions), raters, coach, the coming places, Cloud | S + BB |
| `/rate/[token]` | A rater's form, by link, no account, no referrer, noindex | Token |
| `/product/**` | The super-admin console (§4.11) | SA |
| `/product/login` | The console's own sign-in | P |
| `/product/document` | The product document, public by link in Persian and English, sandboxed under its own CSP | P |

Route handlers:

| Method and path | Module function | Guards |
| --- | --- | --- |
| `GET /auth/callback` | `auth/server/route-handlers.ts` | Google's PKCE code exchange, then redirect |
| `POST /auth/signout` | `auth/server/route-handlers.ts` | Same-origin check; `?scope=everywhere` |
| `GET /auth/landing` | `brand/server/landing.ts` | Where every sign-in lands; follows only a same-site `next` |
| `POST /api/billing/webhook` | `billing/server/webhook-route.ts` | Polar's Standard Webhooks signature; 503 until configured |
| `POST /api/brand/answers`, `/api/brand/v2/answers` | `brand/server/answers-route.ts`, `answers-v2-route.ts` | Switch → Origin → size → session → rate limit → shape |
| `GET /api/brand/export` | `brand/server/brand-data.ts` | Session, Origin, 5 per 10 minutes, `no-store` |
| `POST /api/rate` | `brand/server/rater-route.ts` | Switch → Origin → size → 20/min per IP → 10 per 10 minutes per link |
| `POST /api/weekly-email/stop`, `/api/health-alert/stop` | `dashboard/server/*` | The token in the address (RFC 8058 one-click unsubscribe) |
| `POST /api/csp-report` | `shared/http/csp-report.ts` | Size and type limits; logs CSP violations |

Metadata routes: `robots.ts`, `sitemap.ts`, `icon.png`, `apple-icon.png`; `public/.well-known/security.txt`. There is no `not-found.tsx` or `error.tsx`: the site's 404 is Next's own.

### 4.3 Modules and layers

Behaviour lives in **feature modules** under `src/modules/`, each a small hexagon (**ports and adapters**) with the Clean Architecture dependency rule ([ADR-0008](adr/0008-hexagonal-modules-for-the-website.md), [ADR-0015](adr/0015-architecture-styles-principles-and-patterns.md)):

| Module | Responsibility |
| --- | --- |
| `landing` | `/`, `/install`, `/services`: the painted home page, the install guide, the services' pages |
| `auth` | Sign-up with email confirmation, sign-in (password or Google), two-step verification, reset, email and password changes, sessions, account deletion; the Data Access Layer (`server/session.ts`) and the proxy's logic |
| `dashboard` | Devices and live job status over Realtime, pairing codes, `/connect`, `/welcome`, the email opt-outs |
| `extension` | The extension in the same browser: finding it, one sign-in for both ([ADR-0025](adr/0025-one-sign-in-for-the-website-and-the-extension.md)) |
| `billing` | Polar checkout, portal, *Refresh*, the webhook, `PlanGate`, `/pricing`, `/account/billing` ([ADR-0042](adr/0042-payments-and-entitlements-with-polar.md)) |
| `brand` | The brand book: consent, tests and scoring, interview, analyses, the 20-section book and its editor, coach, raters, export and delete, the visual identity |
| `brand-ai` | The server-only gateway to the brand AI (Z.ai), with prompts, knowledge, budget, guardrails and logging behind ports |
| `admin` | The super-admin console at `/product` |
| `product-docs` | The product document at `/product/document` and its versions |
| `algorithm` | The digest of X's open ranking code, from `data/<yyyy-mm>.json` |

Each module is split into layers with one-way dependencies:

| Layer | Holds | May import |
| --- | --- | --- |
| `domain/` | Types, rules, error codes and messages; pure functions | Its own `domain/`, `zod`, `@xomoni/bridge` |
| `application/` | Use cases and the **ports** (interfaces) they need | `domain/`, its own `application/` |
| `infrastructure/` | **Adapters** implementing ports with Supabase or HTTP; row ↔ domain mappers | `domain/`, `application/`, `shared/supabase`, `@supabase/*`, `@xomoni/db` |
| `server/` | The server composition root: wires use cases to adapters per request; Server Actions; route handler bodies; page data | Its module, other modules' `server/`, `shared/` (and must import `server-only`) |
| `client/` | The browser composition root (for example the Realtime feed, browser auth) | `domain/`, `application/`, `infrastructure/`, `shared/supabase/browser` |
| `ui/` | React components (`'use client'` where needed) | `domain/`, `client/`, `server/actions.ts`, `shared/ui`, `shared/config`, other modules' `ui/` |

`npm run arch` enforces 13 `web-*` rules ([ARCHITECTURE.md §7](ARCHITECTURE.md#7-enforced-rules)): the domain is pure, UI never touches Supabase or use cases, the Supabase SDK stays behind adapters, modules talk only through `server/` and `ui/`, routes stay thin, server files import `server-only`, and only billing's two writers may use the service-role client.

**A module walked through, `product-docs`:** `domain/document.ts` (types, language choice, size checks, pure) → `application/ports.ts` (the `ProductDocumentStore` port) and `application/product-docs.ts` (use cases) → `infrastructure/supabase-product-docs.ts` (`rpc('public_product_document')`, row mappers from `@xomoni/db`) → `server/document.ts` (`server-only`; the route handler's body; deps injected with production defaults) → `client/product-docs.ts` (the upload use case wired to the browser client) → `ui/manage.tsx` (Fluent component) → `app/product/document/route.ts` (one line). Server composition roots take a `deps` argument with production defaults, so tests inject fakes without mocking modules.

### 4.4 Data access and sessions

- **Clients** (`src/shared/supabase/`): `createServerSupabase()` (per request, over `cookies()`, `server-only`), `createBrowserSupabase()` (Client Components), `createProxySupabase(request)` (the proxy, carrying refreshed cookies), and `watchSessionEmail` (header display only). Session cookies last 30 days and renew on refresh. The website uses only the **publishable key**; the **service-role key** is read only in `billing/infrastructure/supabase-admin.ts`, for `apply_billing_event`.
- **The Data Access Layer** (`modules/auth/server/session.ts`): `currentViewer()`, `requireViewer(returnTo)` (redirects to `/login?next=`, or to `/login/two-factor` when a code is owed), `requireAccount()`, `viewerIsSuperadmin()`. It calls `connection()` first and verifies the JWT with `getClaims()`, never `getSession()`. The console adds `requireSuperadmin()` (`modules/admin/server/access.ts`), the brand book `requireBrandSession()`.
- **Everything runs as the person.** Adapters call `supabase.rpc('<function>', { named_args })` or query tables with the person's session; Row Level Security and security-definer functions decide. The website never filters by user id itself. Adapters map Postgres codes to domain problems (`42501` refused, `P0002` not found) and never show database messages.
- **Interactive auth runs in the browser** (`modules/auth/client`): sign-up, sign-in, reset and credential changes call Supabase Auth from the person's browser, so Supabase's per-IP limits and the captcha apply to the person ([ADR-0011](adr/0011-email-and-password-sign-in.md)). The server reads the resulting cookie.
- **Realtime** (`modules/dashboard`): `realtime.setAuth()`, then the private channel `dashboard:<user id>`, listening for broadcasts of `jobs` and `devices` changes. If the join fails, the dashboard says it isn't live and keeps its last read.
- **Types:** adapters type rows with `@xomoni/db`'s generated `Database` type.

### 4.5 The proxy and the gates

`src/proxy.ts` matches `/dashboard/*`, `/account/*`, `/product/*`, every brand page's root (`BRAND_PAGE_ROOTS`: `/journey/*`, `/cloud/*`, `/book/*` and the rest, #765), `/reset-password` and the auth pages; marketing pages, `/api/*`, `/auth/*` and `/rate/*` are not matched, so they stay static. In order:

1. **The brand book's switch:** on a brand page while `BRAND_BOOK` is off, rewrite to the site's 404 before any session work.
2. **The session:** `getClaims()` refreshes the cookies; factors are listed only when the token isn't `aal2`.
3. **Signed out on a protected path:** redirect to `/login?next=` (`/product/login` for the console).
4. **The console:** signed in but not a super-admin (`is_superadmin()`): rewrite to the site's 404, with a real 404 status.
5. **Two-step verification owed:** redirect to `/login/two-factor?next=`.
6. **Signed in on a guest page:** redirect to `/dashboard`.
7. Otherwise pass, with `Cache-Control: private, no-store`.

Why the proxy answers 404s itself: under Cache Components, a page's own `notFound()` streams inside a 200. **The proxy is a convenience, not the boundary:** pages call `requireViewer`/`requireSuperadmin`, actions re-check, and the database checks a third time.

### 4.6 Authentication

- **Methods:** email and password (confirmation by email, 10+ characters with letters and digits, mirrored in `auth/domain/credentials.ts` and pinned to `supabase/config.toml` by a test), and Google OAuth (PKCE in the browser, `/auth/callback`).
- **Two-step verification:** TOTP authenticator apps through `supabase.auth.mfa` ([ADR-0036](adr/0036-two-step-verification-with-an-authenticator-app.md)). A session at `aal1` with a verified factor counts as signed out in the proxy, the DAL and the database (`mfa_satisfied()` in restrictive policies).
- **Captcha:** Cloudflare Turnstile on sign-up, password sign-in and reset; the token goes to Supabase Auth, which verifies it with the secret in its config.
- **Emailed links** land on `/auth/confirm?token_hash=…&type=…&next=…` and verify only on the person's click; no account enumeration (the same answer for unknown addresses); every `next` passes through `safeNextPath`.
- **Landing:** every sign-in goes through `GET /auth/landing`, which sends the person home: the brand roadmap while the brand book is on, else the dashboard.
- **Account deletion:** needs a sign-in within the last 10 minutes (the token's `amr`), ends any Polar subscription first, then calls `delete_account()`.

### 4.7 Security on the web

- **Headers on every response** (`shared/config/security-headers.ts`, [ADR-0014](adr/0014-security-headers-and-a-static-csp.md)): a static Content-Security-Policy (scripts only from the site and Turnstile, connections only to the site and its Supabase project, `frame-ancestors 'none'`, `require-trusted-types-for 'script'` with one `default` policy, violations reported to `/api/csp-report`), HSTS for two years, `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy, COOP and CORP `same-origin`, and a `Permissions-Policy` that turns off camera, microphone, geolocation, payment and USB. `'unsafe-inline'` stays in `script-src` because Next streams page data in inline scripts and nonces would make every page dynamic.
- **Trusted Types** (`shared/config/trusted-types.ts`): script URLs only from `/_next/static/` and Turnstile, HTML only without `<`. Keep the Vercel Toolbar off; its loader breaks under Trusted Types.
- **No raw HTML:** ESLint bans `dangerouslySetInnerHTML` in the website; Markdown and SVG are rendered from typed data.
- **Origin checks** on state-changing route handlers (`shared/http/same-origin.ts`).
- **Rate limits** per person, IP or link on the brand routes and actions (answers 120/min, AI requests 12/min, coach 10/min, rater links, exports 5 per 10 minutes, billing *Refresh* 1/min). They are in-memory per server instance; the database's limits (daily AI budget, link caps) are the real backstop.
- **Secrets never reach the browser:** `check-browser-bundle.mjs`, the last step of `npm run verify` (so of CI), fails when a server secret's name or value appears in `.next/static`.

### 4.8 Styling, theming and the design system

- **Fluent UI everywhere** ([ADR-0019](adr/0019-fluent-ui-everywhere.md)): components from `@fluentui/react-components`, styles with `makeStyles` and `tokens`, no literal colours, no Tailwind. Griffel renders styles on the server through `shared/ui/fluent-provider.tsx` (`useServerInsertedHTML`), and the dark theme's variables are written under `prefers-color-scheme: dark` so there is no flash.
- **Themes** come from `@xomoni/fluent-theme/sky`: Fluent on Sky material ([ADR-0064](adr/0064-sky-material-xomonis-own-design-system.md)), light and dark, WCAG AA checked on every surface. The extension keeps the main entry's brand-blue themes. The site follows the system's light or dark setting today; making it light by default, with Light, Dark or System chosen in the account, is in review ([#640](https://github.com/pirdehi/xomoni/issues/640)).
- **The painting exception** ([ADR-0053](adr/0053-the-home-hero-is-a-painting.md), [ADR-0056](adr/0056-the-home-page-is-painted-throughout.md), [ADR-0058](adr/0058-a-sign-in-page-on-the-painting.md), [ADR-0059](adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)): the home page, the services' pages and the sign-in windows are a server-rendered SVG painting from seeded geometry (`landing/domain/hero-scene.ts`, `day-sky.ts`, `steps-scene.ts`) styled with CSS Modules; only the motion control runs in the browser, with a pause button and `prefers-reduced-motion`.
- **Fonts:** self-hosted with `next/font`: Sky material's Gloock (display text, 32 px and up), Onest and Vazirmatn (Persian) site-wide, the painting included, and 15 open-licensed families for brand books. Code uses the system's monospace.
- **Sky material:** Xomoni's design system ([ADR-0064](adr/0064-sky-material-xomonis-own-design-system.md), [spec](design/sky-material.md)), direction *Time of day*. Its tokens, CSS and icons are `@xomoni/sky-material`; its rules, including the banned "AI default look", are in the console at `/product/sky-material` (data in `modules/admin/domain/materials.ts`), and `npm run sky:check` fails on a new banned font, `backdrop-filter`, pill radius or 8/12/16/24 px radius against a baseline that only shrinks. New UI follows those rules.
- **Accessibility:** every page is checked by axe in the browser tests (serious or critical violations fail), in light and dark; components use Fluent's accessible primitives, names and roles.

### 4.9 Configuration, environment variables and feature switches

Every variable the website reads is documented in [`apps/web/.env.example`](../apps/web/.env.example); `npm run docs:check` fails otherwise. In production they are set in the Vercel project, separately for Production and Preview.

| Variable | Kind | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | The Supabase project; the key is protected by RLS. The build fails without the URL. |
| `NEXT_PUBLIC_SITE_URL` | Public | The public origin for OAuth and email links (falls back to the Vercel URL) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public | Turnstile's site key (always-pass test key locally and in CI) |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Bypasses RLS; billing's webhook and *Refresh* only |
| `POLAR_API_URL`, `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET` | Secret (token, secret) | Polar's API and webhook |
| `POLAR_PRODUCT_*`, `POLAR_FOUNDING_DISCOUNT_ID` | Config | Polar product ids per plan; the founders' discount |
| `ZAI_API_KEY` | Secret | The brand AI's key; without it the gateway is unavailable |
| `BRAND_AI_BASE_URL`, `BRAND_AI_MODEL`, `BRAND_AI_DAILY_CALLS` | Config | Default `https://api.z.ai/api/paas/v4`, `glm-4.7-flash`, 60 calls per person per day |

Feature switches, all read on the server:

| Switch | Values | Effect |
| --- | --- | --- |
| `BRAND_BOOK` | `on`, `preview`, else off | Off: every brand page, brand route and rater link is the site's 404, answered first by the proxy. `preview`: super-admins only. The home page reads it from the environment so it stays static (a change needs a redeploy). |
| `BRAND_TESTS_V2` | `on`, `sample`, else off; unset on a Vercel preview means `sample` | The five tests (Phase 23), behind `BRAND_BOOK` |
| `BILLING_PAGES` | `1` | Shows `/pricing`, `/terms-of-sale`, `/refunds`, `/account/billing` and the paid parts of the legal pages. Off in production until the maintainer approves them. |
| `XOMONI_PAYWALL` | `off` | Opens every paid part (also a build flag of the extension) |
| Test-only: `BRAND_AI_FAKE`, `XOMONI_E2E_FAKE_AI`, `XOMONI_E2E_DIGESTS`, `XOMONI_E2E_BRAND_FLAG`, `NEXT_PUBLIC_E2E_STORE_LISTINGS`, `NEXT_PUBLIC_XOMONI_TEST_EXTENSION_ID` | `1` or an id | Honoured only on localhost; the fake AI is refused when `VERCEL_ENV=production`. Must stay empty on Vercel. |

### 4.10 Server-side integrations

- **Polar** (payments, `modules/billing`): plain `fetch` with a bearer token and a 10-second timeout, no SDK. Checkout, customer portal and ending a subscription are Server Actions that redirect only to Polar's own origins. The webhook verifies the Standard Webhooks HMAC-SHA256 signature (±5 minutes) before reading the body and calls `apply_billing_event` through the service-role client; it is the only writer of plans. Events: `subscription.*` and `order.paid`/`order.refunded` for the 30-day pass. Plans are read with `my_entitlement()` and checked with `@xomoni/entitlements`.
- **Z.ai** (the brand AI, `modules/brand-ai`, [ADR-0051](adr/0051-a-trained-domain-only-brand-ai.md)): `runBrandTask({ kind })` in `server/gateway.ts` for sections, analyses, the interview, the coach and classification. OpenAI-compatible `POST /chat/completions` with JSON output, per-task token and time limits, up to 4 tries with jittered backoff on 429 and 5xx, one request at a time per process. Prompts and knowledge notes come from the database (`brand_prompt`, `brand_kb_search`); the person's data goes as data in the user message, never in the system message; the answer is checked against the task's schema and the clinical rules, with one retry fed the problem; the coach runs behind a domain guardrail; every call is logged without text (`brand_log_ai_usage`). A deterministic fake model serves the tests.
- **The extension** (`modules/extension`): `chrome.runtime.sendMessage(extensionId, …)` through `externally_connectable`, with the messages of `@xomoni/bridge`. `ExtensionSessionSync` in the root layout keeps the site and the extension signed in together.

### 4.11 The super-admin console

The console at `/product` ([ADR-0048](adr/0048-a-private-product-document-for-super-admins.md), `modules/admin`) is where Xomoni's super-admins run the product: an overview with the brand funnel, every account (search, sort, stage filter, paging with TanStack Table) with sign out everywhere, suspend and restore, and delete, each written to an audit log; the maintainer's roadmap; Xomoni's brand book and Sky material; this technical document; the product document and its versions; the audit log.

- **Who is a super-admin:** a row in `public.app_admins`, added by the maintainer with SQL only. The console has its own sign-in at `/product/login`.
- **Three gates:** the proxy answers anyone else with a real 404; each page and action calls `requireSuperadmin()`; each `admin_*` database function checks `is_superadmin()` and `mfa_satisfied()` itself and writes `admin_audit` in the same transaction.
- **Pages that hold content as code** (brand book, Sky material, technical doc) keep it in `domain/` as plain data or text and are view-only. The technical doc page draws `docs/TECHNICAL.md` through a small Markdown reader (`domain/markdown.ts`) as React elements, never as HTML.

## 5. Frontend: the extension (`apps/extension`)

### 5.1 Platform and build

The extension is a **Chrome Manifest V3** extension (minimum Chrome 116; works in Edge and other Chromium browsers) written in TypeScript with a **React 19** dashboard on **Fluent UI v9**. It is the only part of Xomoni that acts on X.

| What | How |
| --- | --- |
| Build | **Vite 8** (rolldown) builds `dashboard.html`, its assets and the module service worker `sw.js`; **esbuild** then bundles the two content scripts (`inject.js`, `content.js`) as classic IIFEs (`scripts/build-content.mjs`), target `chrome111`. Output: `apps/extension/dist`. Vite empties `dist`, so `build` always runs both steps. |
| Store build | `npm run build:store` (`--mode store`): swaps the one-click updater for a stand-in so nothing imports `src/update/`, and strips the GitHub host permissions and CSP sources from the manifest. |
| Paywall flag | `XOMONI_PAYWALL=off` at build time opens every paid part. |
| Storage | **Dexie 4** over IndexedDB (database `xomoni`, schema version 9); `chrome.storage.session` only for the worker tab's id; `localStorage` only for the theme. |
| State | No store library: persisted data through Dexie's `useLiveQuery`, runner state and toasts through `useSyncExternalStore`. |
| Routing | Hash routing in `App.tsx` (`#/overview`, `#/cleanup`, `#/library`, `#/vault`, `#/reach`, `#/jobs`, `#/activity`, `#/watch`, `#/settings`). |
| i18n | None: the UI is English. Only reading X's page is multilingual (23 spellings of *Delete*). |
| Dev preview | `npm run preview:ui`: the dashboard with demo data and stubbed `chrome.*` (`src/dev`, never shipped). |

### 5.2 Manifest and permissions

`apps/extension/public/manifest.json` is written by hand:

- **Permissions:** `storage`, `unlimitedStorage`, `notifications`, `idle`, `power`, `downloads`. No `host_permissions`, `tabs`, `scripting` or `alarms`. `optional_host_permissions` for GitHub's release hosts, asked on the first *Update now* and dropped after each download (zip build only).
- **Content scripts** on `https://x.com/*` at `document_start`: `inject.js` in the page's `MAIN` world, `content.js` in the isolated world.
- **`externally_connectable`:** only `https://xomoni.com/*`.
- **CSP for extension pages:** `script-src 'self'`, `object-src 'none'`, connections only to the Supabase project and GitHub's release hosts.
- **The fixed id:** the manifest's `key` will be the Chrome Web Store item's public key, set together with `STORE_EXTENSION_IDS` in `@xomoni/bridge` (a test fails if only one is set).
- `tests/manifest.test.ts` checks that every permission is used, and only in the files [STORE-LISTING.md](STORE-LISTING.md) names.

### 5.3 The JavaScript contexts and how they talk

| Context | Code | Can use |
| --- | --- | --- |
| Dashboard page (extension origin) | `ui/` + `engine/` + `cloud/` + `update/` | `chrome.*`, IndexedDB, React, `fetch` to Supabase (status only) and GitHub releases. **Jobs run here, not in the service worker.** |
| Timer worker | `engine/timer-worker.ts` | Keeps timers from being throttled while the tab is in the background |
| Service worker | `background/` + `cloud/website.ts` | `chrome.*`, IndexedDB; messages from xomoni.com's top frame |
| x.com tab, isolated world | `content/` | X's DOM (every selector is in `content/dom.ts`), runtime messaging |
| x.com tab, page world | `inject/` | X's own `fetch`/XHR responses, read only, never sends |

- **Page world → content script:** a private `MessageChannel` (never `window.postMessage`) carries captures of 10 GraphQL operations X's page already makes (timelines, search, post detail, the four mutations, the profile) with only the rate-limit headers.
- **Content script → service worker:** `chrome.runtime.sendMessage` with `ingest`, `profile`, `rate` and `incoming` messages, each checked and copied field by field (`shared/inbound.ts`) before anything is stored.
- **Dashboard → content script:** `chrome.tabs.sendMessage` with actor commands (`delete`, `unlike`, `unretweet`, `scroll`, `readPosts`, `canary`, `archivePress`…); the content script accepts only its own extension's pages.
- **xomoni.com → service worker:** nine `@xomoni/bridge` message types (hello, pair, sign-in, sign-out, job, open, read, settings, plan), from the top frame only, serialised in turn.
- **Shared state:** IndexedDB, Web Locks (`xomoni-runner`, `xomoni-update`) and a few `kv` hand-offs.

### 5.4 The engine

`src/engine/` runs jobs: **cleanup** (delete posts, replies, reposts, likes), **scan** (build the inventory), **watch** (read-only searches) and **archive** (request and fetch X's archive). Its core depends on **ports** (`engine/ports.ts`: `XTab`, `Notifier`, `Presence`), wired to Chrome adapters in the composition root `engine/platform.ts`; a dependency-cruiser rule and an ESLint rule keep `chrome` out of the core, and tests run the engine on fake ports.

- **Runner and job states:** `queued` → `running` ↔ `waiting` (needs the person) → `paused` / `blocked` (a safety stop) / `completed` / `cancelled` / `failed`. One job at a time, under the `xomoni-runner` Web Lock; jobs still running when the dashboard closed come back `paused`.
- **The worker window:** a 500×760 popup window on x.com. Covering it pauses the job unless *Run hidden* shares the tab ([ADR-0020](adr/0020-run-hidden-by-sharing-the-x-tab.md)).
- **Pacing** (`limiter.ts`, [ADR-0012](adr/0012-one-fifth-of-every-x-limit.md)): at most one fifth of every limit X publishes (for example 10 deletions per 15 minutes where X allows 50), hourly and daily caps, active hours (8–23 by default), work sessions of 25–50 minutes with rests, batch pauses, log-normal delays (80–120 s per deletion on the *Careful* preset), live rate-limit headers, a penalty that grows on refusals and shrinks on success, and a warm-up for new accounts.
- **Safety** ([ADR-0013](adr/0013-risk-ladder.md), [PLAYBOOK.md](PLAYBOOK.md)): every X refusal is classified (rate limited, daily limit, automation flag 226, suspended, locked, restricted, logged out…). The **risk ladder** has five levels, from Normal to Full stop; only a typed `RESUME` lifts a full stop. Circuit breakers: consecutive failures, repeated needs, a 3-hour outage, quota retries, a canary before the first action of each kind, and sample re-checks of 1 in 25 actions (an action X confirmed but didn't apply is a silent block → full stop).
- **Consent:** the first job per X account needs the typed phrase `I UNDERSTAND` (`@xomoni/consent`).

### 5.5 Data in the browser

IndexedDB (Dexie) holds the extension's data; none of the X content leaves the computer ([ADR-0004](adr/0004-x-data-stays-local.md)).

| Tables | What |
| --- | --- |
| `accounts`, `items`, `jobs`, `logs`, `limits`, `kv` | The X accounts, the inventory of posts, replies, reposts and likes, jobs, the activity log, rate limits seen, settings and state (v1) |
| `reads`, `risk`, `checks`, `consents`, `daily`, `incoming` | Reads in the last 24 h, risk events, sample checks, consents, daily counts, replies to you (v2–v7) |
| `vaultImports`, `analyticsPosts`, `analyticsDays`, `accountEvents`, `labelMonths` | The vault of X's official files ([ADR-0043](adr/0043-the-vault-x-files-kept-on-the-computer.md)): import ledger, analytics, timeline, *Under the hood* labels (v8–v9) |

- Versions only add tables; there are no data migrations between them.
- **Moving data** ([ADR-0032](adr/0032-move-data-between-xomoni-versions.md)): *Export everything* writes one `xomoni-export` file (version 2, SHA-256 checksum, every table but `consents`, never the cloud token); *Import* checks the whole file first, then merges in one transaction (newer wins, nothing deleted).
- **The vault's export** ([ADR-0044](adr/0044-an-open-export-of-the-vault.md)) is a ZIP of CSV and JSON.

### 5.6 The link to xomoni.com

- **Pairing** ([ADR-0018](adr/0018-pair-the-extension-with-a-one-time-code.md), [ADR-0024](adr/0024-connect-a-browser-with-one-click.md)): the website makes a one-time code (`create_pairing_code()`); `/connect` hands it to the extension through `externally_connectable` with a nonce, or the person types it. The extension trades it with `pair_device()` for a **device token** and confirms the masked account before reporting anything.
- **Transport:** plain `fetch` POSTs to PostgREST (`${SUPABASE}/rest/v1/rpc/<function>`) with the publishable key and the token as an argument; no supabase-js, no session. The token is kept in IndexedDB, out of the content scripts' reach.
- **What travels:** job status only (`device_report`: up to 50 job summaries, a heartbeat every 5 minutes, a report 10 s after a change), the daily counts if the person chose so (`device_report_stats`), and nothing else. The answer carries the newest release and the account's plan, kept with 7 days of grace offline.
- **One sign-in** ([ADR-0025](adr/0025-one-sign-in-for-the-website-and-the-extension.md)): a sign-in on the website signs the extension in with a one-time code; a sign-out on either side signs out the other.

### 5.7 Updates

- **Store installs** update through the store (once Xomoni is listed, [ADR-0034](adr/0034-distribution-through-the-browsers-stores.md)).
- **Zip installs** can update in one click ([ADR-0033](adr/0033-one-click-updates-for-the-zip-install.md)): the person picks the folder Xomoni was loaded from once (File System Access API); *Update now* downloads the release from GitHub, verifies its **Ed25519** signature with Web Crypto against `update/release-keys.json`, checks every path, the version, and that it asks for no more access and no newer browser, writes the files under the runner's lock (all or nothing, with a journal for rollback) and reloads. **The key list is empty today, so one-click updates are off until a signing key is added** ([RELEASING.md](RELEASING.md)).

### 5.8 Extension rules to remember

- Code in `shared/` imported by `content/` or `inject/` runs in x.com's origin: no IndexedDB, no `chrome.*` there.
- The areas don't import each other except `ui/` → `engine/`, `cloud/`, `update/`; ten `ext-*` dependency rules enforce it.
- Every X selector lives in `content/dom.ts`, and the synthetic fixtures in `apps/web/e2e/fixtures/x` must follow it.
- After changing the service worker or a content script, reload the extension and the x.com tab.
- Anything that acts on X follows [PLAYBOOK.md](PLAYBOOK.md); never forge headers, solve captchas, read cookies or hide automation ([ADR-0003](adr/0003-no-credentials-no-evasion.md)).

## 6. Backend: Supabase

### 6.1 What "the backend" is here

Xomoni has **no custom API server**. Its backend is:

1. **Supabase** ([ADR-0005](adr/0005-supabase-and-vercel.md)): **PostgreSQL 17** with **Row Level Security on every table**, **Supabase Auth**, **Realtime**, **Vault**, and the `pg_cron` and `pg_net` extensions. The database's **security-definer functions are the API**: the website and the extension call them by name through Supabase's Data API (PostgREST). Business rules that guard data (limits, shapes, ownership, scoring, audit) live in SQL, next to the data.
2. **The website's server code** on Vercel (§4): Server Actions, route handlers, the billing webhook and the brand AI gateway, for work that needs a secret (Polar, Z.ai, the service-role key) or must run on a server.

There are **no Edge Functions** (rejected in [ADR-0018](adr/0018-pair-the-extension-with-a-one-time-code.md) and [ADR-0031](adr/0031-weekly-email-of-the-daily-numbers.md): one SQL function does the job without a second runtime) and **no storage buckets**.

Everything about the backend is code ([ADR-0010](adr/0010-configuration-as-code.md)): `supabase/config.toml` (auth, API, local stack, production overrides under `[remotes.production]`), `supabase/migrations/` (38 files, `20261030033839_init.sql` to `20261208180000_brand_rater_link_order.sql`), `supabase/templates/` (11 email templates) and `supabase/tests/database/` (29 pgTAP files). See [`supabase/README.md`](../supabase/README.md).

### 6.2 Supabase services in use

| Service | How Xomoni uses it |
| --- | --- |
| **Auth** | Email and password (confirmation required, 10+ characters with letters and digits), Google OAuth, TOTP two-step verification (up to 10 factors), Turnstile captcha, refresh-token rotation, 1-hour JWTs. Production limits: 30 emails an hour, 30 sign-ins and 30 token checks per 5 minutes per IP. Emails through Resend's SMTP (`no-reply@xomoni.com`), from 11 templates (6 auth emails, 5 security notices). |
| **Postgres** | 38 tables, about 150 functions, 17 triggers, 64 policies (25 restrictive). `auto_expose_new_tables = false`. |
| **Realtime** | One private broadcast channel per person, `dashboard:<user id>`, admitted by a policy on `realtime.messages`; a trigger on `devices` and `jobs` broadcasts each change there (`dashboard_broadcast`). The tables are not in the `supabase_realtime` publication. Public channels are off in the dashboard. |
| **Vault** | One secret, `resend_api_key`, read only by the email-sending functions; set by hand, never in a migration. |
| **pg_cron** | `weekly-email` (Mondays 07:00 UTC, `send_weekly_emails()`) and `health-alert` (every 5 minutes, `send_health_alerts()`). |
| **pg_net** | HTTP POSTs to Resend's API from those functions, with `List-Unsubscribe` headers. |

### 6.3 The schema by domain

| Domain | Tables | Notes |
| --- | --- | --- |
| Devices and jobs | `devices`, `jobs`, `device_pairings`, `device_tokens`, `extension_releases` | At most 10 devices per account, 1,000 jobs per device; `jobs.state_reason` is forced empty (no X text); `risk_level` 0–4 as a number only. Codes and tokens stored as SHA-256 hashes; a token expires after 90 days unused. |
| Daily numbers | `daily_stats_choices`, `daily_stats` | Opt-in counts per X account per day, only the columns [ADR-0026](adr/0026-daily-numbers-in-the-cloud.md) lists, 0 to 10⁹, the last 400 days. |
| Emails and alerts | `weekly_emails`, `health_alerts`, `health_alert_levels`, `health_alert_queue` | Opt-in, with random stop tokens the website never reads ([ADR-0031](adr/0031-weekly-email-of-the-daily-numbers.md), [ADR-0047](adr/0047-an-email-when-x-warns-an-account.md)). |
| Billing | `entitlements`, `billing_events`, `billing_settings` | One plan row per account (`free`, `plus`, `pro`), written only by `apply_billing_event` (service role); each webhook delivery logged without its body; the `live` sales switch. No email, name or card. |
| Super-admin | `app_admins`, `admin_audit`, `product_plan` | Who is a super-admin; the audit log (no foreign keys, so it outlives accounts); the maintainer's published plan. |
| Product document | `product_documents`, `product_document_publications` | Append-only versions, Persian and English; the public list of published slugs. |
| Brand book (private content) | `brand_instruments`, `brand_kb_entries`, `brand_prompts`, `brand_rater_forms` | The tests, the AI's knowledge base (full-text search) and prompts, seeded from a private repository by `tooling/brand-seed.mjs`; a version people have used is frozen. No policy: read only through functions, the scoring key never leaves the database. |
| Brand book (a person's own) | `brand_profiles`, `brand_test_sessions`, `brand_test_answers`, `brand_test_results`, `brand_interview_turns`, `brand_analyses`, `brand_books`, `brand_book_versions`, `brand_book_sections_jobs`, `brand_coach_messages`, `brand_events`, `brand_ai_usage`, `brand_consents` | Owner-only; a person writes directly only what they type (column grants); everything Xomoni makes is written by functions. The stage moves only forward. |
| Raters | `brand_rater_invites`, `brand_rater_responses` | Links stored as token hashes (14 days, one answer); answers released only pooled, from three ([ADR-0061](adr/0061-raters-answer-by-link-pseudonymous-released-at-three.md)). |

Every table a person owns references `auth.users` with `on delete cascade`, so deleting the account deletes their data. The full description is in [ARCHITECTURE.md §6](ARCHITECTURE.md#6-data).

### 6.4 The API: functions by caller

| Caller | Functions (examples) | How it is gated |
| --- | --- | --- |
| **Anyone** (`anon`) | The extension's device functions `pair_device`, `device_report`, `device_report_stats`, `device_set_daily_stats`, `unpair_device`; `stop_weekly_email`, `stop_health_alert`; `billing_live`, `public_product_document`; the rater link's `brand_rater_open`, `brand_rater_submit`, `brand_rater_withdraw` | The secret is an argument (a device token, a stop token, a link token), checked against its hash |
| **A signed-in person** (`authenticated`) | `create_pairing_code`, `delete_account`, `set_daily_stats`, `set_weekly_email`, `set_health_alert`, `my_entitlement`, `mfa_satisfied`, `is_superadmin`; the brand book's `brand_start`, `brand_start_test`, `brand_complete_test`, `brand_save_analysis`, `brand_queue_book`, `brand_save_book_version`, `brand_export_my_data`, `brand_delete_my_data`; the five tests' `brand_*_v2` and consents; the rater links | `auth.uid()` and, for an account with an authenticator app, `aal2` (`require_second_factor()`) |
| **A super-admin** | `admin_overview`, `admin_users`, `admin_user`, `admin_set_banned`, `admin_sign_out_user`, `admin_delete_user`, `admin_audit_log`, `admin_brand_*` | Granted to `authenticated`, but each starts with `is_superadmin() and mfa_satisfied()` and writes `admin_audit` in the same transaction; refuses the caller's own account and another super-admin |
| **The billing webhook** (`service_role`) | `apply_billing_event` | Only the service role may run it; idempotent by webhook id; stale and future events refused |
| **The database itself** (owner, via pg_cron) | `send_weekly_emails`, `send_health_alerts` | Revoked from every API role |

Conventions every function follows: `security definer` with `set search_path = ''`; every grant made by name (nothing is exposed by default); errors carry a `hint` the clients map (`second_factor_required`, `device_limit`, `reauthentication_needed`…). `supabase/tests/database/exposure.test.sql` pins the exact list of what `anon` and `authenticated` may run, so a new function must be added there too.

### 6.5 The security model in the database

- **Nothing is exposed by default** (#149): default privileges revoked, every grant by name; `anon` has no table access at all; a pgTAP test checks the whole schema.
- **Row Level Security on every table**: a person reads and writes only their own rows; private content has no policy at all and is reachable only through functions.
- **Two-step verification is enforced in the database**: restrictive policies `mfa_satisfied()` on every personal table and on the Realtime channel; functions call `require_second_factor()`.
- **Secrets are hashed**: pairing codes, device tokens and rater links are stored as SHA-256.
- **Limits in SQL**: devices, jobs, rows per report, emails per week, alerts per six hours, rater links per day, knowledge-base query sizes, admin page sizes; `delete_account()` needs a sign-in within the last 10 minutes.
- **What is never stored**: post text, likes, the inventory, X credentials or cookies ([ADR-0004](adr/0004-x-data-stays-local.md)).

### 6.6 Changing the schema

1. Write a new migration in `supabase/migrations/` (`supabase migration new <name>`), starting with a `--` comment that says what it changes and why (`docs:check` fails otherwise). Never edit a migration that has been pushed.
2. Grant every new table or function by name, add Row Level Security, and update `exposure.test.sql`.
3. Changing a function's arguments or return type means `drop function` and re-create, then re-grant (`device_report` has been re-created five times; copy its latest body).
4. Write pgTAP tests in `supabase/tests/database/` that prove the rule and its refusals; run `supabase test db`.
5. Regenerate the types: `npm run gen -w @xomoni/db` with the CLI version CI pins (2.116.0); CI fails on any drift.
6. After the pull request merges, the maintainer applies it to production by hand: `supabase db push` (§12.3).

### 6.7 Local stack

`supabase start` (Docker or Colima) runs Postgres, Auth, Realtime, Studio and Mailpit; `supabase status` prints the URLs and keys for `apps/web/.env.local`; `supabase db reset` rebuilds from the migrations; after a `config.toml` change, `supabase stop && supabase start`. `supabase/.env` (git-ignored) must hold the Google client id and secret, because `env()` in the config needs them to exist.

| Service | Local address |
| --- | --- |
| API (REST, Auth, Realtime) | http://127.0.0.1:54321 |
| Postgres | 127.0.0.1:54322 |
| Studio | http://127.0.0.1:54323 |
| Mailpit (every local email) | http://127.0.0.1:54324 |

Locally, Turnstile uses Cloudflare's always-pass keys and every email lands in Mailpit.

## 7. Shared packages

The two apps never import each other ([`apps-are-independent`](ARCHITECTURE.md#7-enforced-rules)); what both need lives in `packages/`, shipped as TypeScript source (the website lists them in `transpilePackages`).

| Package | What it holds | Used by |
| --- | --- | --- |
| [`@xomoni/bridge`](../packages/bridge/README.md) | The messages xomoni.com and the extension exchange in one browser, with strict parsers; `WEBSITE_ORIGIN`; the stores' fixed extension ids | Both |
| [`@xomoni/consent`](../packages/consent/README.md) | The informed-consent text and phrase shown before an X account's first job | Both (and `/risks`, the README) |
| [`@xomoni/entitlements`](../packages/entitlements/README.md) | Plans, the paid features, `hasPlan()` and `planAccess`, the 7-day offline grace, the `XOMONI_PAYWALL=off` build | Both |
| [`@xomoni/fluent-theme`](../packages/fluent-theme/README.md) | Xomoni's Fluent UI themes: the brand ramp, light and dark, AA checked (the extension); Sky material's, at `/sky` (the website) | Both |
| [`@xomoni/sky-material`](../packages/sky-material/README.md) | Sky material's tokens as TypeScript and as `sky.css` custom properties, the squircle and grain helpers, the contrast check and the icons | The website |
| [`@xomoni/db`](../packages/db/README.md) | The generated `Database` type and row aliases | The website's adapters only |

The five hand-written packages are pure and tested at 100% coverage.

## 8. External services

| Service | Used for | Called from | Secret lives in |
| --- | --- | --- | --- |
| Vercel | Hosting xomoni.com, preview deployments | Git integration | Vercel project settings |
| Supabase | Auth, database, Realtime, Vault, cron | The website (session or service role), the extension (device token) | Vercel (service-role key), `supabase/.env` (config secrets), Vault |
| Polar | Checkout, subscriptions, the customer portal, webhooks ([ADR-0042](adr/0042-payments-and-entitlements-with-polar.md)) | The website's server | Vercel |
| Z.ai | The brand AI's model, `glm-4.7-flash` by default ([ADR-0051](adr/0051-a-trained-domain-only-brand-ai.md)) | The website's server only | Vercel |
| Resend | Auth emails (SMTP from Supabase Auth); weekly and health-alert emails (HTTP from Postgres) | Supabase | `supabase/.env` (SMTP), Vault (API key) |
| Cloudflare Turnstile | The captcha on auth forms | The browser (widget), Supabase Auth (verification) | `supabase/.env` |
| Cloudflare DNS | `xomoni.com` records (DNS only), Resend's DKIM and SPF | — | — |
| Google | Sign-in with Google (OAuth) | Supabase Auth | `supabase/.env` |
| GitHub | Code, CI/CD, issues, releases (the extension's zips and signatures) | Developers, Actions, the extension's updater | GitHub environments |
| Chrome Web Store, Edge Add-ons | Distribution of the extension (prepared, not yet submitted) | `store.yml` | The `stores` environment |
| X (`xai-org/x-algorithm`) | The public ranking code the monthly digest reads | `algorithm-digest.yml` | — |

## 9. Security and privacy, across the layers

| Concern | Rule | Where it is enforced |
| --- | --- | --- |
| Acting on X | Only the extension, at a human pace, through X's own page; no forged headers, captchas, cookies, proxies or evasion | [ADR-0002](adr/0002-drive-x-ui-not-the-api.md), [ADR-0003](adr/0003-no-credentials-no-evasion.md), [PLAYBOOK.md](PLAYBOOK.md), the engine's limiter and risk ladder |
| X content | Never leaves the browser; the cloud gets status and counts only | [ADR-0004](adr/0004-x-data-stays-local.md), SQL checks (`state_reason` empty, fixed stats columns), browser tests (`private-by-design`) |
| The website's power over X | View-only: it can't start, resume or approve work | [ADR-0006](adr/0006-website-is-view-only.md), the bridge's message set |
| Access to data | RLS on every table, grants by name, functions that check the caller | Migrations, `exposure.test.sql`, pgTAP |
| Two-step verification | `aal2` required in the proxy, the DAL and the database | [ADR-0036](adr/0036-two-step-verification-with-an-authenticator-app.md) |
| Browser attacks on the website | Static CSP, Trusted Types, no raw HTML, Origin checks, no framing | [ADR-0014](adr/0014-security-headers-and-a-static-csp.md); every browser test fails on a CSP violation |
| The extension's code | No remote code, no `eval`, CSP `script-src 'self'` | `npm run remote-code:check` |
| Secrets | In Vercel, `supabase/.env`, Vault or GitHub environments; never in git (`env(…)` in `config.toml`) | `check-browser-bundle.mjs`, `store-api.test.mjs` (no store key in any tracked file) |
| Super-admin actions | Three gates and an audit log in the same transaction | `modules/admin`, `admin_*` functions |
| The brand AI | Server only; the person's data as data; schema-checked answers; clinical and domain guardrails; no text in logs | [ADR-0051](adr/0051-a-trained-domain-only-brand-ai.md), [ADR-0052](adr/0052-non-clinical-psychometrics.md), `tooling/brand-ai-eval.mjs` |
| Releases | SHA-pinned actions, reproducible zips, checksums, SLSA provenance, Ed25519 signatures once a key is set, human approval | [§11.7](#117-releases-and-the-stores) |

Report vulnerabilities as [SECURITY.md](../SECURITY.md) says.

## 10. Testing

Every change brings tests on both sides, backend and frontend, including the failure and security cases ([TESTING.md](TESTING.md), [ADR-0017](adr/0017-test-standard.md)). Coverage thresholds only go up.

| Kind | Tool | Where | Runs in |
| --- | --- | --- | --- |
| Website unit and component tests | Vitest 5, V8 coverage, happy-dom (per file: `// @vitest-environment happy-dom`), Testing Library | Next to each source file (`src/**/*.test.ts(x)`); fakes in `apps/web/test/fakes` | `npm test`, verify, CI |
| Extension unit and component tests | Vitest 5, happy-dom, fake-indexeddb, a stubbed `chrome` | `apps/extension/tests/` | same |
| Package tests | Vitest, 100% coverage threshold | `packages/*/src/*.test.ts` | same |
| Database tests | pgTAP (`supabase test db`), each file in `begin … rollback` | `supabase/tests/database/` (29 files, about 1,250 assertions) | CI's `database` job |
| Website browser tests | Playwright against the local Supabase stack; emails read from Mailpit; a fake Polar on localhost; the fake AI | `apps/web/e2e/*.spec.ts` (70 specs) | CI's `e2e` (8 shards) and `e2e-edge` |
| Extension browser tests | Playwright with the built extension on synthetic x.com pages, no network ([ADR-0040](adr/0040-test-the-extension-against-recorded-x-fixtures.md)) | `apps/web/e2e/extension/` (45 specs), fixtures in `apps/web/e2e/fixtures/x` | CI's `e2e` (3 shards × 4 workers) |
| Release smoke test | Playwright on two releases' zips: install, update, rollback, move | `apps/web/e2e/release/` | By hand before a tag ([RELEASING.md](RELEASING.md)) |
| Tooling tests | `node:test`, fake `gh` and `curl` | `tooling/*.test.mjs` | verify, CI |
| Accessibility | axe-core in Playwright: serious or critical violations fail | `e2e/a11y*.spec.ts` and any test via `expectNoSeriousA11yViolations` | CI |

**Coverage thresholds** (lines / statements / branches / functions): website 96 / 95 / 92 / 93 (pages in `src/app` are covered by the browser tests instead), extension 87 / 85 / 81 / 92, packages 100.

**Gates around the tests:**

- `npm run tests:check`: every source file must be imported by at least one test, or be listed as exempt with a reason.
- **User scenarios** ([ADR-0038](adr/0038-user-scenarios-for-every-user-facing-task.md), [scenarios/README.md](scenarios/README.md)): every user-facing task has `docs/scenarios/<issue>-<slug>.md` with at least 20 Given/When/Then scenarios across nine categories (happy, invalid, error, security, empty, cancel, a11y, browser, persistence), each proven by a Playwright test titled `S<issue>-NN …` and tagged `@task-<issue>`. `npm run scenarios:check` checks them both ways.
- **Data lifecycle** ([ADR-0057](adr/0057-data-features-prove-their-whole-lifecycle.md)): a feature that takes or shows a person's data declares `crud:` and proves each operation succeeding and refused, end to end against the database.
- **Guards in every website browser test** (`e2e/support/test.ts`): `cspGuard` fails a test on any Content-Security-Policy violation, `polarGuard` on any request to the real Polar. Import `test` from `./support/test`, not from `@playwright/test`.

Running them:

```bash
npm test                                                # every workspace's unit tests, with coverage
npm test -w @xomoni/web -- src/modules/admin            # one folder, while you work
supabase start && supabase test db                      # database tests
npm run test:e2e -w @xomoni/web                         # website browser tests (needs supabase start)
npm run test:e2e -w @xomoni/web -- --grep @task-646     # one task's scenarios
npm run test:e2e:extension -w @xomoni/web               # the extension in a real browser (no Docker)
XOMONI_E2E_BROWSERS=msedge npm run test:e2e -w @xomoni/web   # the same in Edge
```

Locally the website's browser tests run `next dev`; CI builds the site for production once, in `build-site`, and each website shard runs `next start` on that build (§11.3). The extension's browser tests run at a simulated night (`TZ`), so a test that starts a job must turn active hours off.

## 11. CI/CD

### 11.1 The pipeline

```text
 change ──▶ git push ──▶ pre-push hook: npm run verify:changed (fast, the changed files)
                │
                ▼
         pull request on GitHub
                │   ci.yml: verify (4 parts, builds included) · database · changes · build-site · e2e (shards) · e2e-edge (gate)
                │   pr-policy.yml: pr-policy · dependency-review
                │   Vercel: preview deployment of the branch (when the website changed)
                ▼
         all required checks green ──▶ squash merge to main (protected, no bypass)
                │
                ├──▶ Vercel builds and deploys xomoni.com (production), live in about a minute
                ├──▶ ci.yml again on main: everything, Chromium and Edge, at most 9 parts at once, never cancelled
                ├──▶ by hand: supabase db push / config push (when supabase/ changed)
                │
                ├──▶ nightly.yml 02:23 UTC: full CI + npm audit, one issue while red
                └──▶ tag vX.Y.Z ──▶ release.yml: CI · readiness · build · publish (approval) · release-check
                                         └──▶ store.yml by hand: upload, then publish to the stores
```

Everything runs on GitHub-hosted `ubuntu-latest` runners with Node 22. Every action is **pinned to a full commit SHA** (only `actions/*`, `github/*` and `supabase/setup-cli` are allowed; `tooling/workflows.test.mjs` enforces it), every checkout uses `persist-credentials: false`, workflow inputs reach scripts only through `env:`, and workflows start with no permissions, granting each job only what it needs. Dependabot opens weekly npm (minor and patch grouped) and Actions updates; CodeQL runs as GitHub's default setup.

The account runs at most **20 jobs at once** across every workflow, and a pull request asks for about 15. How long each stage takes, where the time goes and the rules that keep the queue short are in [DELIVERY.md](DELIVERY.md).

### 11.2 The local gate

`npm install` points git at [`.githooks`](../.githooks/pre-push) (`tooling/install-git-hooks.mjs`, skipped on CI and Vercel). The **pre-push hook** clears the `GIT_*` variables (tests that run git in a temporary folder must never reach the real repository), then runs `npm run verify:changed`, or the full suite with `XOMONI_FULL_VERIFY=1 git push`.

`npm run verify` (`tooling/verify.mjs`, steps and groups in `tooling/verify-suite-lib.mjs`) is the **full suite**, all CI's `verify` runs, in order, stopping at the first failure. CI runs it in four parts side by side, one per group (`npm run verify -- --group <part>`, #662); each step is in exactly one group:

| # | Step | Script | CI part |
| --- | --- | --- | --- |
| 1 | Formatting | `format:check` | `checks` |
| 2 | Lint and code documentation (TSDoc on every export) | `lint` | `lint` |
| 3 | Types | `typecheck` | `checks` |
| 4 | Architecture rules | `arch` | `checks` |
| 5 | Documentation | `docs:check` | `checks` |
| 6 | README from the feature registry | `readme:check` | `checks` |
| 7 | Test presence | `tests:check` | `checks` |
| 8 | User scenarios | `scenarios:check` | `checks` |
| 9 | Sky material: no banned defaults (ADR-0064) | `sky:check` | `checks` |
| 10 | Tooling tests | `test:tooling` | `checks` |
| 11 | No remote code in the extension's build | `remote-code:check` | `checks` |
| 12 | Release dry run | `release:dry-run` | `checks` |
| 13 | Store build dry run | `store:dry-run` | `checks` |
| 14 | Unit tests and coverage, one step per workspace with tests | `test -w <workspace>` | `web-unit` for `apps/web`, `unit` for the others |
| 15 | Website build (`next build`, which type-checks the e2e tests too) | `build -w @xomoni/web` | `checks` |
| 16 | No server secret in the browser bundle (#421) | `node tooling/check-browser-bundle.mjs` | `checks` |

Steps 15 and 16 run with CI's public placeholders (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; `WEB_BUILD_ENV` in `tooling/verify-changed-lib.mjs`), which win over `apps/web/.env.local`. `next build` writes `.next`, apart from `next dev`'s `.next/dev`, so a running dev server is not disturbed.

`npm run verify:changed` is the **fast mode**, scoped to the files changed since the merge base with `origin/main` (uncommitted and untracked included, `tooling/verify-changed-lib.mjs`): Prettier and ESLint on the changed files, `tsc` for the workspaces a change reaches, always the architecture, docs, README, test-presence, scenario and Sky material checks, only the tooling tests that read a changed file, the remote-code check and the release and store build dry runs when the extension is reached (or the release scripts or `CHANGELOG.md` changed), `vitest related` without coverage. It never builds the website (#672): CI's `build-site` builds it once for every pull request and checks its bundle, and a local `next build` made each push wait about 7 minutes, one push at a time behind the heavy-run lock. `npm run verify` and `XOMONI_FULL_VERIFY=1 git push` still build it. Skipped steps show their reason in the summary. A change to `package.json` or the lockfile runs the full suite. A docs-only push takes seconds. What it can miss (a type-aware lint error in an unchanged file, a coverage drop), CI catches. `git push --no-verify` skips the hook; CI still runs everything.

### 11.3 `ci.yml`: the checks on every pull request and on `main`

Triggers: every pull request, every push to `main`, a merge queue (inactive: a user-owned repository can't have one), and calls from `release.yml` and `nightly.yml`. Concurrency cancels a superseded run of the same ref, except on `main`, where a newer push waits behind the run in progress (#660); each run on `main` tests what the commits since the previous tested run can affect, so a replaced run's merge is covered by the next (ADR-0068).

| Job | What it does |
| --- | --- |
| `verify (<part>)` | Four parts side by side, `checks`, `lint`, `unit` and `web-unit`, each `npm ci` → `npm run verify -- --group <part>` and nothing else, so together they run exactly what a laptop's `npm run verify` runs (§11.2): the checks, the extension's build with the remote-code check, the release dry run (`release.mjs check` and `package`), the store build dry run (its remote-code check and `package-store`), the unit tests per workspace with their coverage thresholds, the website's production build and `check-browser-bundle.mjs` (no server secret in the browser bundle). `lint` (2–3 min), the extension's and the packages' unit tests (`unit`, 2–2.5 min) and the website's (`web-unit`, 3–3.5 min, the slowest) have a part each, everything else shares `checks` (2–2.5 min); about 4 minutes in all, from 9.5 as one job (#662). Public placeholders stand in for the environment. `tooling/workflows.test.mjs` keeps each part to those two commands and the matrix equal to the groups; `tooling/verify-suite.test.mjs` proves every step is in exactly one group. |
| `verify` | The gate branch protection requires: it runs even when a part failed or was cancelled (`if: always()`), and passes only when every part passed. |
| `database-checks` | Supabase CLI 2.116.0: `supabase db start` (every migration on a fresh database) → `supabase db lint --level warning --fail-on warning` → `supabase test db` (pgTAP) → regenerate `@xomoni/db`'s types and fail on any diff. On a pull request only when it changes `supabase/`, `packages/db/`, `ci.yml`, the root package files or Prettier's config (`tooling/ci-database-lib.mjs`, decided by `changes`); always on `main`, nightly and releases. (#665) |
| `database` | The gate branch protection requires, as `e2e` is of the shards: it runs even when `database-checks` failed, was cancelled or was skipped (`if: always()`), and passes only when the checks passed, or when `changes` said this run didn't need them. |
| `changes` | `tooling/ci-changes.mjs` decides which browser-test spec files the change can affect, and in how many parts (§11.4). Node's built-ins only, on a sparse checkout of `tooling/` and `apps/web/`. It also decides whether the database checks run (`tooling/ci-database-lib.mjs`). |
| `build-site` | When a website shard runs: the website's production build, once, with the browser tests' variables (`playwright.build.config.ts`, `e2e/support/site-env.ts`), `check-browser-bundle.mjs` (no server secret in the browser bundle), and `.next` uploaded for the shards (#590). After `npm ci`, and before the build, it keeps `node_modules` in the Actions cache for the lockfile and Node, which `database-checks` and the shards restore instead of running `npm ci` (#665). |
| `e2e (<part>)` | The matrix of parts, in Chromium: on a push to `main`, the website's suite in 8 shards (each with its own `supabase start`, without Studio and the unused services) and the extension's in 3 shards × 4 workers; on a pull request, the files its change can affect, in parts sized to them (§11.4). Each part runs the files of its matrix row (`matrix.files`, passed as `E2E_FILES`), balanced by each file's duration in `tooling/e2e-durations.json`, so the parts end together rather than one taking twice another (#657; `tooling/e2e-shard.mjs` prints the same split of a full run). The website's shards start the build `build-site` made (`XOMONI_E2E_PREBUILT=1`, refused if it was built for another stack). They start Supabase first, in the background, beside the install, the download and Chromium's, with its ports reserved from outgoing connections and `storage-api` pulled beside the other images, and wait for it before the tests (#665); `node_modules` comes from `build-site`'s cache. Chromium is cached by Playwright's version, its system packages installed with three tries. On a push to `main`, at most six parts at once (#660). The HTML report is uploaded on failure (7 days). |
| `e2e` | A gate that passes only when every part passed, or when no part was needed. It exists because a skipped required check would count as passed. |
| `e2e-edge (<part>)`, `e2e-edge` | The same in Microsoft Edge, and its gate. On a pull request it plans no parts and passes; on `main` it runs the files the merge can affect, nightly and for releases everything ([ADR-0055](adr/0055-faster-ci-changed-areas-edge-on-main-merge-queue.md), [ADR-0068](adr/0068-publish-first-test-after.md)), on `main` at most three parts at once (#660), and a failure there says *Edge failed on main after the merge*. |

Required checks on `main`: `verify`, `database`, `e2e`, `e2e-edge`, `pr-policy`, `dependency-review`, plus no CodeQL alert at high or above.

### 11.4 Which browser tests a pull request runs

Publish first, test after ([ADR-0068](adr/0068-publish-first-test-after.md)): a pull request runs no browser test unless it carries the `e2e` label, and then only the spec files its change can affect (#664, ADR-0055 decision 17); a push to `main` runs the files the merged commits can affect, in both browsers; the nightly run and a release run every file of both suites in both browsers. `build-site` runs whenever a change reaches the website, and `e2e` fails when it fails. A failed CI on `main` opens the issue *Main failing after a merge* (`main-report.yml`, `tooling/main-report.mjs`); the next green night closes it. `tooling/ci-changes.mjs` reads the changed files (`git diff <base>...<head>` for a pull request, `<last tested>..<after>` for a push to `main`, from the commit main's previous CI run tested) and the graph of `apps/web` (`tooling/e2e-affected-lib.mjs`):

- **The import graph.** Every file under `apps/web/src`, `e2e` and `test` (not `fixtures/`) and the configs at `apps/web`'s top, with their `import`, `export … from`, `import()`, `require()` and CSS `@import`, through the `@/` and `@test/` aliases and relative paths. A changed file reaches every file that imports it, directly or not.
- **Routes.** From the App Router's files: `page` and `route` (and `sitemap`, `robots`) at their address, route groups and slots left out, an intercepting route (`@auth/(.)login`) at the address it shows. A `layout`, `template`, `loading`, `error`, `not-found`, `default` or icon reaches every page in its folder.
- **Spec files.** A spec file visits the routes named by the strings, templates and regular expressions in it and in what it uses of the helpers and modules it imports (each file cut into its top-level statements: the ones declaring the names it imports, what those use, and those that run when the file loads) (`page.goto('/journey')`, `` `/tests/${id}` ``, `toHaveURL(/\/welcome$/)`, `?next=%2Fdashboard`). A page calls the handlers (`route.ts`) its own modules name, so a handler's change reaches the spec files that visit those pages. Links between pages are not followed: they would lead every page everywhere.
- **Selection.** A spec file runs when it changed, when it imports a changed file, or when it visits a route a changed file reaches. The website's spec files that name no route run for every change that reaches a page. A unit test (`*.test.ts(x)`) and documentation run nothing; a deleted spec file runs nothing.

What runs a suite whole:

| Changed path | Suites |
| --- | --- |
| The root layout and what it imports, `@auth/default.tsx` (any slot's non-page file at the root), the root's icons | Website |
| `src/proxy.ts`, `src/instrumentation*`, `src/shared/**` and what it imports, `next.config.*` | Website |
| A file under `src/` that reads `process.env` (a flag or a setting) | Website |
| Any file under `src/` while one there loads a module by a computed name (`import(name)`) | Website |
| `playwright.config.ts` and what it imports; `playwright.extension.config.ts` and what it imports | Its suite |
| A file under `apps/web` the graph has no text for (`public/`, fixtures, a deleted module) or that reaches no page and no spec file | By the rules below |
| `apps/web/e2e/extension/**` | Extension |
| `apps/web/e2e/support/`, `e2e/fixtures/`, `playwright*`, `apps/web/package.json`, `apps/web/tsconfig.json` | Both |
| Other `apps/web/**` | Website |
| `apps/extension/**` | Extension |
| Anything else (`packages/`, `supabase/`, the lockfile, root configs, `.github/`, `tooling/`) | Both |

The number of parts: the selected files' recorded seconds (a new file counts as the median, a test that runs alone once per worker) divided by `WORKERS` (`tooling/ci-changes-lib.mjs`: the website's `WEBSITE_WORKERS`, the extension's 4) and by `PART_SECONDS` (270), rounded up, at least 1 and at most the suite's `SHARDS` (8 and 3). Each part's files are `balance`d by duration and written into the matrix row (`files`), which the part passes to Playwright as `E2E_FILES`; an empty list is refused, as it would mean every file. A pull request runs in Chromium only. If the diff can't be read, both suites run whole. The job's summary lists each selected file and why (which changed file reached it), or why a suite runs whole, and that the rest run on `main` after the merge.

### 11.5 `pr-policy.yml`: the pull request's own rules

Runs on every pull request event (opened, edited, synchronize, labeled…), with no concurrency group on purpose (a cancelled required check would block the merge).

- **`pr-policy`** (`tooling/check-pr.mjs`, Node built-ins only): the description links its task (`Closes #N`, `Fixes #N`, `Resolves #N` or `Part of #N`); a **user-facing** change (pages, `ui/` folders, `shared/ui`, `public/`, the extension's dashboard, content scripts and manifest; the exact list is `USER_FACING` in `tooling/pr-policy-lib.mjs`) brings a `CHANGELOG.md` line and its scenarios; each exemption label (`no-changelog`, `no-scenarios`) has a written reason in the description.
- **`dependency-review`**: fails on a new dependency with a known high or critical vulnerability.

### 11.6 `nightly.yml`

Every day at 02:23 UTC (and by hand): the full `ci.yml` on `main` and `npm audit --audit-level=high`. A red night opens one issue, *Nightly run failing* (label `nightly`), or comments on it; the first green night closes it. While it is open, fixing `main` comes first.

### 11.7 Releases and the stores

The extension is released from a tag; the website is not versioned (it deploys from `main`). Full steps: [RELEASING.md](RELEASING.md).

1. Open the issue `Release vX.Y.Z` from its template; set the same version in `apps/extension/public/manifest.json` and `apps/extension/package.json`; move `## [Unreleased]` in `CHANGELOG.md` to the version; stamp `since` in `docs/features.json`; `npm run readme`; `node tooling/release.mjs check vX.Y.Z`; merge the release pull request; run the release smoke test.
2. Tag the merge commit (`git tag -s vX.Y.Z`) and push the tag. **`release.yml`** then runs:
   - `ci`: the whole `ci.yml` on the tagged commit;
   - `readiness`: one open issue `Release vX.Y.Z`, labelled `release`, opened by a maintainer, every box under *Before the tag* ticked;
   - `build`: the tag must be on `main`; `npm ci --ignore-scripts`; `npm audit`; `npm run verify`; the zip build and the store build, each with the remote-code check; **reproducible zips** (sorted, fixed dates from `SOURCE_DATE_EPOCH`) and `SHA256SUMS`;
   - `publish` (the `release` environment, **approved by the maintainer**, runs no npm code): signs each zip with **Ed25519** when a key is trusted (`RELEASE_SIGNING_KEY`; none yet, so releases go out unsigned with a warning), attaches **SLSA build provenance** to all three zips, creates the GitHub release, comments on the release issue and closes it;
   - `after-release`: **`release-check.yml`** downloads the release as people get it, checks the checksums, the provenance and `releases/latest`, and reports on the issue.
3. Record the version in the database (a migration inserting into `extension_releases`, then `supabase db push`), so extensions hear about it.
4. **`store.yml`** (by hand, from `main`, the `stores` environment): verifies the store zip's checksum and provenance, then `upload` and later `publish` to the Chrome Web Store (API v2) and Edge Add-ons (API v1.1). The stores are prepared but not yet submitted.

Release artifacts: `xomoni-extension.zip` (fixed name for `/releases/latest/download/`), `xomoni-extension-X.Y.Z.zip` (same bytes), `xomoni-extension-store-X.Y.Z.zip` (no updater, never signed), `*.zip.sig` (once signing is on) and `SHA256SUMS`. Tags never move; a failed release is re-run or followed by the next patch.

### 11.8 `algorithm-digest.yml`

On the 20th of each month at 06:17 UTC (and by hand): reads X's public repository `xai-org/x-algorithm` through GitHub's REST API and, when it changed, opens a pull request with a draft digest in `apps/web/src/modules/algorithm/data/` ([ADR-0046](adr/0046-a-public-digest-of-xs-open-ranking-code.md)). It never publishes: a maintainer writes the summary and sets it `published`. A pull request opened by `GITHUB_TOKEN` starts no checks until someone pushes to it.

### 11.9 Repository settings

- **"Protect main" ruleset:** pull request required, the six checks above, no CodeQL alert at high or above, linear history, no force pushes, **no bypass, admins included**. "Require branches up to date" is off since 2026-12-04 ([ADR-0055](adr/0055-faster-ci-changed-areas-edge-on-main-merge-queue.md)): a green pull request merges without updating its branch, and `main`'s full run after each merge is the safety net.
- **Tags `v*`:** only maintainers create them; nobody moves or deletes one; releases are immutable.
- **Environments:** `release` (tags `v*` only, the maintainer's approval, `RELEASE_SIGNING_KEY`) and `stores` (`main` only, the maintainer's approval, the Chrome and Edge keys).
- **Code owners** (`.github/CODEOWNERS`): the gate's own files (`.github/`, `.githooks/`, `tooling/`, the lint, format, TypeScript and architecture configs, `docs/adr/`, `docs/QUALITY-GATES.md`, `AGENTS.md`) belong to the maintainer.
- Changing a rule takes an ADR, the rule, its check and [QUALITY-GATES.md](QUALITY-GATES.md) in one pull request ([ADR-0037](adr/0037-one-written-gate-for-every-merge-and-release.md)).

## 12. Deployment and environments

### 12.1 Environments

| Environment | Website | Database | Extension |
| --- | --- | --- | --- |
| Local | `npm run dev -w @xomoni/web` on http://localhost:3000, `apps/web/.env.local` | `supabase start` (Docker), Mailpit | `npm run build -w @xomoni/extension`, *Load unpacked* `apps/extension/dist` |
| CI | Production build on `localhost:3000` with test switches | A fresh local stack per job | Built per run; synthetic x.com |
| Preview | Vercel's deployment of each pushed branch that changes the website (`https://xomoni-git-<branch>-<team>.vercel.app`, behind Vercel's login), Preview environment variables (`BRAND_TESTS_V2` defaults to `sample`) | The production project | — |
| Production | https://xomoni.com from `main` | Supabase project `ueegjwwmuuxlxyibgokx` (us-east-1), personal organisation | GitHub Releases (zip); the stores once listed |

Visual changes are approved on the branch's Vercel preview before they merge.

### 12.2 The website: Vercel

- Vercel's **Git integration** deploys; no workflow does. Root Directory `apps/web`; Vercel installs from the monorepo root.
- `apps/web/vercel.json`'s `ignoreCommand` skips the build unless something changed since the branch's last deployment (`VERCEL_GIT_PREVIOUS_SHA`, falling back to the last commit) in the website, `packages/`, the root `package.json`, the lockfile or `tsconfig.base.json` (`tooling/vercel.test.mjs` keeps the list complete), so extension-only or docs-only pushes don't use up deployments.
- Environment variables are set in the Vercel project, separately for Production and Preview (§4.9). Switches read only from the environment (`BRAND_BOOK`, `BILLING_PAGES`) take effect with the next deployment.
- Keep the **Vercel Toolbar off** for Production and Preview (it breaks Trusted Types).
- Logs: Vercel's runtime logs (CSP violations appear as `csp violation` lines). There is no log drain or alerting on the current plan.

### 12.3 The backend: Supabase, applied by hand

**Nothing deploys the database automatically.** CI only validates migrations; after a pull request that touches `supabase/` merges, the maintainer applies it:

```bash
# from a checkout of main, with supabase/.env present (the config's env() secrets)
supabase db push                                            # new migrations
supabase config push --project-ref ueegjwwmuuxlxyibgokx     # auth and API settings; prints a diff first
```

- Load `supabase/.env` before `config push`: on 2026-11-05 a push from a checkout without it sent the literal `env(…)` as Google's client id and broke Google sign-in for minutes. Check Google sign-in after each push.
- Production-only secrets deliberately avoid the `SUPABASE_<SECTION>_<KEY>` naming, which the CLI maps onto the config automatically.
- Manual SQL steps, never in a migration: the Vault key (`vault.create_secret`), opening sales (`update public.billing_settings set live = true`), adding a super-admin (`app_admins`), inserting and publishing product document versions, and running the brand seed (`node tooling/brand-seed.mjs <seed-dir>` with `BRAND_SEED_DB_URL`, printing the SQL first).
- The free plan pauses an idle project; the extension keeps the last known plan for 7 days offline.

### 12.4 Where each secret lives

| Secret | Lives in |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY`, `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `ZAI_API_KEY` | Vercel (Production, Preview) |
| Google OAuth client id and secret, `TURNSTILE_SECRET_KEY`, `RESEND_SMTP_API_KEY` | `supabase/.env` (git-ignored), sent by `supabase config push` |
| `resend_api_key` | Supabase Vault |
| `RELEASE_SIGNING_KEY` | GitHub environment `release` |
| Chrome Web Store and Edge Add-ons credentials | GitHub environment `stores` |
| Database password, pooler URL | The maintainer's machine, never in the repository |

CI and nightly runs get no secrets: they use public placeholders and the local stack.

## 13. Local development

### 13.1 Setup

Requirements: Node.js 20.19+ (22 like CI), npm, Docker or Colima, and the Supabase CLI (the version CI pins, 2.116.0, when you regenerate types).

```bash
git clone https://github.com/pirdehi/xomoni.git && cd xomoni
npm install                                         # workspaces + git hooks

# website
supabase start                                      # Postgres, Auth, Realtime, Studio, Mailpit
cp apps/web/.env.example apps/web/.env.local        # fill in from `supabase status`
npm run dev -w @xomoni/web                          # http://localhost:3000

# extension
npm run build -w @xomoni/extension                  # → apps/extension/dist
#   chrome://extensions → Developer mode → Load unpacked → apps/extension/dist
npm run watch -w @xomoni/extension                  # rebuild on change (reload the extension after)
npm run preview:ui -w @xomoni/extension             # the dashboard with demo data, no X needed
```

To try the console locally, sign up, then make yourself a super-admin in the local database (`insert into public.app_admins (user_id, role) values ('<your user id>', 'superadmin');` in Studio's SQL editor, http://127.0.0.1:54323), and open http://localhost:3000/product.

### 13.2 Everyday commands

| Task | Command |
| --- | --- |
| Before pushing | `npm run verify` (or let the hook run the fast mode) |
| Format | `npm run format` |
| A workspace's tests while working | `npm test -w @xomoni/web -- <path>` |
| Regenerate the database types | `npm run gen -w @xomoni/db` |
| Reset the local database | `supabase db reset` |
| Update both READMEs after a feature change | `npm run readme` |
| Update the console's copy of this document | `npm run technical-doc` |
| Plan CI's browser suites for a diff | `GITHUB_EVENT_NAME=pull_request GITHUB_EVENT_PATH=<event.json> node tooling/ci-changes.mjs` |

## 14. How a change is made: conventions

**The definition of done** ([QUALITY-GATES.md](QUALITY-GATES.md), [CONTRIBUTING.md](../CONTRIBUTING.md), [AGENTS.md](../AGENTS.md)):

1. **An issue** for the task, and a branch from `main`.
2. **The right layer**: website modules `domain` → `application` → `infrastructure` / `server` / `client` / `ui`; extension areas around `shared/`. `npm run arch` tells you when you got it wrong.
3. **Strict TypeScript** ([ADR-0016](adr/0016-strict-typescript-and-type-aware-lint.md)): no `any` (outside data is `unknown` until narrowed), no `!` outside tests, no `@ts-ignore`, every promise handled, every `switch` exhaustive. ESLint's inline disables are refused by configuration.
4. **Documentation as you go**: a TSDoc comment on every export (what it is for and anything non-obvious, never a restatement of the name); the unit's README; `docs/ARCHITECTURE.md` and an ADR (copy [`adr/template.md`](adr/template.md)) when structure or a decision changes; `apps/web/.env.example` for a new variable; `docs/features.json` and `npm run readme` for a feature people see; this document when a layer, the stack or a workflow changes.
5. **Tests on both sides**, with the failure and security cases; for a user-facing change, a `CHANGELOG.md` line under `## [Unreleased]` and 20 scenarios with their Playwright tests.
6. **`npm run verify`** passes; push; open a pull request whose description links the task and fills in the template's safety checklist.
7. **Link the task**: the issue is in its phase's milestone, and merging the pull request closes it ([ADR-0067](adr/0067-the-plan-lives-in-the-product-console.md)).
8. Green checks, review, **squash merge**. For a visual change, approval on the Vercel preview first. After merge: `supabase db push` / `config push` if the backend changed.

**Never** ([AGENTS.md](../AGENTS.md)): forge X headers, solve captchas, use proxies, spoof fingerprints or hide automation; ask for, store or read X passwords or cookies; send X content to any server; let the website start, resume or approve work on X; commit secrets; disable a lint, architecture or documentation rule to make a check pass.

**Commits:** one imperative summary line under about 72 characters, then the why. Markdown is not formatted by Prettier (`*.md` is ignored), so keep tables and lists tidy by hand.

## 15. Things that surprise newcomers

1. **Next.js 16 is not the Next.js you know**: `proxy.ts` instead of middleware, Cache Components, `notFound()` streaming inside a 200. Read the bundled docs first.
2. **The proxy is a convenience**: every page, action and database function checks again.
3. **Switches read from the environment need a redeploy** (`BRAND_BOOK`, `BILLING_PAGES`), because the pages that read them are static.
4. **Never use `getSession()` on the server**; use the DAL (`requireViewer`, `currentViewer`), which verifies the JWT with `getClaims()`.
5. **A merged migration is not live** until the maintainer runs `supabase db push`; the same for `config.toml` and `config push`.
6. **Every new database object needs explicit grants** and an update to `exposure.test.sql`; changing a function's signature means drop, re-create and re-grant.
7. **Generated files** (§3.3) are overwritten by their generators and checked by tests: edit the source, then run the generator.
8. **Rate limits on the website are per server instance**, in memory; the database's limits are the real ones.
9. **Jobs run in the extension's dashboard tab**: closing it pauses the job; only one tab can run jobs.
10. **The extension's browser tests run at night** (simulated), so active hours must be turned off in a test that starts a job.
11. **A website browser test must import `test` from `e2e/support/test.ts`** to get the CSP and Polar guards.
12. **Pull requests run no browser test** unless labelled `e2e`, and never Edge; `main` runs what the merge can affect after it, and the nightly run everything ([ADR-0068](adr/0068-publish-first-test-after.md)).
13. **The CLI version matters**: regenerate `@xomoni/db` with the Supabase CLI version CI pins, or the drift check fails.
14. **One-click updates are off** until a signing key is listed in `apps/extension/src/update/release-keys.json`; releases so far are unsigned.
15. **Known small drifts**, to fix when touched: `.github/CODEOWNERS` names `apps/web/vitest.config.ts`, but the file is `vitest.config.mts`; `supabase/config.toml` points `[db.seed]` at a `seed.sql` that doesn't exist; `.env.example` says only the webhook reads the service-role key, but billing's *Refresh* action does too (the architecture rule allows exactly those two).

## 16. Where to read more

| To learn | Read |
| --- | --- |
| The units, layers, patterns and every enforced rule | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Why a decision was made | [adr/README.md](adr/README.md) (63 records) |
| The definition of done and every gate | [QUALITY-GATES.md](QUALITY-GATES.md) |
| The tests each change needs | [TESTING.md](TESTING.md) |
| Setting up and contributing | [CONTRIBUTING.md](../CONTRIBUTING.md) |
| How Xomoni behaves toward X, and why | [PLAYBOOK.md](PLAYBOOK.md) · [فارسی](PLAYBOOK.fa.md), [RESEARCH.md](RESEARCH.md) |
| Releasing the extension and the stores | [RELEASING.md](RELEASING.md), [STORE-LISTING.md](STORE-LISTING.md) |
| What is done and what is next | The [milestones](https://github.com/pirdehi/xomoni/milestones); the plan in the product console ([ADR-0067](adr/0067-the-plan-lives-in-the-product-console.md)) |
| A unit's own rules and files | Its `README.md`: [website](../apps/web/README.md), [extension](../apps/extension/README.md), [supabase](../supabase/README.md), each module and area |
| Every document in `docs/` | [The docs map](README.md) |
| Security reports | [SECURITY.md](../SECURITY.md) |
