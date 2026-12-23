# `apps/web`: xomoni.com

The public website and account area for Xomoni, built with Next.js 16 (App Router, Cache Components) and Supabase, deployed on Vercel. It hosts the landing, install, legal and risks pages, sign-in, and a live, read-only view of the extension's jobs. It never acts on X ([ADR-0006](../../docs/adr/0006-website-is-view-only.md)).

## Run it locally

```bash
supabase start                                  # from the repo root; needs Docker
cp apps/web/.env.example apps/web/.env.local    # then fill in the values from `supabase status`
npm run dev -w @xomoni/web                      # http://localhost:3000
```

Local emails (confirmation, password reset) land in Mailpit at http://127.0.0.1:54324.

| Script | What it does |
| --- | --- |
| `npm run dev -w @xomoni/web` | Development server |
| `npm run build -w @xomoni/web` | Production build |
| `npm run typecheck -w @xomoni/web` | Generates route types, then runs `tsc` |
| `npm test -w @xomoni/web` | Unit and component tests with coverage: domain rules, use cases, adapters, server code and every UI component ([docs/TESTING.md](../../docs/TESTING.md)) |
| `npm run test:e2e -w @xomoni/web` | End-to-end tests in Chromium against the local Supabase stack (run `supabase start` first); `XOMONI_E2E_BROWSERS=msedge` runs them in Edge |
| `npm run test:e2e:extension -w @xomoni/web` | The built extension in a real browser, on x.com pages served from synthetic fixtures, with no network and no Supabase (ADR-0040) |
| `npm run test:e2e:release -w @xomoni/web` | The release smoke test, before a tag: the candidate's zip and the previous release's (`XOMONI_E2E_EXTENSION`, `XOMONI_E2E_PREVIOUS`), a clean install, an update in place, a rollback and a move ([releasing](../../docs/RELEASING.md#the-smoke-test-of-the-zips)). Not part of CI |

## Structure

```
src/
  app/            routes only: pages, layouts, route handlers (thin)
                  `@auth/` is the root layout's slot for the sign-in window over a page (ADR-0059): `(.)login`,
                  `(.)signup`, `(.)forgot-password` and `(.)login/two-factor` intercept those addresses when the
                  client router goes there
  modules/
    algorithm/    the digest of X's open ranking code at /algorithm and /algorithm/<yyyy-mm>, from digest files in the repository (ADR-0046)
    billing/      payments with Polar (ADR-0042): POST /api/billing/webhook, Polar's signed events, the only writer of plans; a person's plan for the pages
    brand/        the brand book (ADR-0050, ADR-0051, ADR-0052): its rules and the seed's adapter, the consent's texts, the
                  privacy and terms sections, and *Your brand data* on /account with GET /api/brand/export (#547); My
                  Brand Book at /journey in the dashboard's menus, and GET /auth/landing, where a new account starts (#544)
    auth/         identity: sign-up and email confirmation, sign-in, two-step verification (/login/two-factor), password reset, account settings, sessions
    dashboard/    the dashboard's places (/dashboard, /dashboard/<place>), devices and live job status, /connect, where the extension's Sign in finishes, /welcome, which Xomoni opens once installed (#244), and /weekly-email/stop with POST /api/weekly-email/stop, where the weekly email stops (ADR-0031)
    extension/    the Xomoni extension in this browser: one sign-in for the site and the extension (ADR-0025)
    landing/      the landing page at / and the install guide at /install
    admin/        the super-admin console at /product (#516): its own sign-in at /product/login, the overview, users and
                  their actions, the audit log and the maintainer's plan, for super-admins only
    product-docs/ the product document at /product/document, public by link in Persian and English (ADR-0049), and
                  its versions at /product/documents, in the console, for super-admins only (ADR-0048)
  shared/
    config/       public site constants, the site URL, the security headers, and what each page tells search
                  engines and link previews (#513)
    supabase/     Supabase client factories (server, browser, proxy)
    ui/           layout components used by every page
  proxy.ts        refreshes the session on signed-in and auth routes
e2e/              Playwright tests for every auth flow (real Supabase Auth, emails from Mailpit), the dashboard
                  (devices and jobs seeded as the extension reports them) and the security headers; every test
                  fails on a Content-Security-Policy violation. fixed-id.spec.ts loads a real unpacked test
                  extension with a fixed `key` (e2e/fixtures/fixed-id-extension, #302). A test titled S<issue>-NN
                  and tagged @task-<issue> proves that user scenario in docs/scenarios/ (#338). a11y.spec.ts runs
                  axe on every page; any test may call expectNoSeriousA11yViolations (e2e/support/a11y.ts, #342).
                  social-previews.spec.ts reads every public page and its card as LinkedIn, Facebook and the other
                  apps that preview a link do (#513)
  extension/      the built extension in a real browser (playwright.extension.config.ts, ADR-0040): its dashboard,
                  and its content script on x.com pages from e2e/fixtures/x, synthetic and served with no network
  release/        the release smoke test on two releases' zips (playwright.release.config.ts, #419), with the same
                  harness as extension/
```

Each module is split into `domain/`, `application/`, `infrastructure/`, `server/`, `client/` and `ui/` layers; the rules are in [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md#4-website-appsweb) and are checked by `npm run arch`.

The favicons (`src/app/icon.png`, and `src/app/favicon.ico` at 16, 32 and 48 pixels), the Apple touch icon (`src/app/apple-icon.png`, 180 × 180) and the logo (`public/logo.png`, in the header and in Supabase's emails) are Xomoni's mark, drawn by the extension's [`scripts/icon.mjs`](../extension/scripts/icon.mjs) with `npm run icons -w @xomoni/extension` ([ADR-0054](../../docs/adr/0054-the-logo-is-a-chromosome-figure-in-four-colours.md)). The same command writes `public/omoni.svg`, the letters the header shows after the mark as a mask in the text's color, so the two make the logotype, and `public/brand-kit`, the logo's seven SVG versions that the console's brand book shows and offers as downloads (#599). Don't edit them by hand: `tooling/brand.test.mjs` fails when they no longer match the drawing. The home page's screenshots in `public/screens` are taken by `npm run store:images -w @xomoni/extension`.

## Link previews

What LinkedIn, Facebook, X, WhatsApp, Telegram, Slack, Discord, iMessage, Bluesky and Mastodon show for a shared link (#513):

- **Each public page names itself** with `publicPage({ path, title, description, ownCard })` from `src/shared/config/page-metadata.ts`: its canonical address, `og:url`, title, description, and a complete `openGraph` (Next.js merges metadata shallowly, so a page's `openGraph` replaces the root layout's). The root layout names no address of its own. Signed-in pages and one-time links use `privatePage(title)`: noindex, nofollow, and no address. A new public page uses `publicPage`; `e2e/social-previews.spec.ts` lists the pages a crawler is checked on.
- **Share cards**, 1200 × 630 PNG, are `opengraph-image.tsx` routes drawn with `next/og` by `src/shared/ui/share-card.tsx`, once at build time and from the repository's files only, in Xomoni's brand ([brand book](../../docs/brand/README.md), #599): the logotype in colour from `public/brand-kit` (written by `make-icons.mjs`, so a new logo reaches the cards with the next build), the logo's ink and its four colours, one in each corner, and Sky material's fonts, Gloock for the headline and Onest for the rest (static TrueType copies in `src/shared/ui/fonts/`, since the drawing library takes no variable font or WOFF2; SIL Open Font License, `licenses/fonts/`). The home page, /install, /risks, /privacy, /terms, /services and each service's page (/services/brand-book, /services/footprint, /services/planning) have their own (words in `src/shared/config/share-cards.ts`, each from its page); the other public pages share the home page's. A service's page names its card itself, with that card's text alternative (`publicPage`'s `ownCard: { alt }`), since one card file draws all three. The logotype, the headline and the message sit in the middle 630 × 630, so a square crop keeps them; a card stays under 300 KB, which WhatsApp needs. Next.js copies the Open Graph card to `twitter:*` with `summary_large_image`. To look at the cards, open `/opengraph-image`, `/install/opengraph-image` and so on.
- **Other sites may load the cards and icons** (`Cross-Origin-Resource-Policy: cross-origin`, `EMBEDDABLE_PATHS` in `security-headers.ts`); everything else keeps `same-origin`.
- **No social account is named** (`twitter:site`, `sameAs`) until the maintainer confirms Xomoni's own.

## Environment

All variables are listed with explanations in [`.env.example`](.env.example). In production they are set in the Vercel project (`xomoni`, personal scope). `npm run docs:check` fails if code reads a variable that isn't documented there.

`BILLING_PAGES` stays unset in Production until the maintainer approves the terms of sale, the refund policy, the privacy page's part about paid plans (#420), `/pricing` and `/account/billing` (#422): these pages then answer 404 and nothing links to them. Set it to `1` on a Preview to review the drafts, each marked *Draft*; the browser tests run with it on. Approving them means removing the `draft` notices, then setting it in Production; the pages are prerendered, so it takes effect with the next deployment.

## Deployment

Vercel builds this app with Root Directory `apps/web` on every push that changes what it is built from since the branch's last deployment (`vercel.json`'s `ignoreCommand` diffs from `VERCEL_GIT_PREVIOUS_SHA`, not just the last commit: this app, `packages/`, the root `package.json`, lockfile and `tsconfig.base.json`; `tooling/vercel.test.mjs` keeps the list complete), so pushes that touch only the extension, docs or tooling don't use up the plan's daily deployments; `main` deploys to https://xomoni.com. The Vercel Toolbar stays off in the project's settings: its loader breaks the site under Trusted Types ([ADR-0014](../../docs/adr/0014-security-headers-and-a-static-csp.md)). Database and auth settings are deployed separately from [`supabase/`](../../supabase/README.md).

## Depends on

- [`packages/db`](../../packages/db/README.md) for the database types (adapters only).
- [`packages/consent`](../../packages/consent/README.md) for the informed-consent text on `/risks`.
- Supabase (Auth, Postgres, Realtime) through `src/shared/supabase`.
