# Contributing to Xomoni

Thanks for helping. Xomoni acts on people's X accounts, so the bar is: safe first, then correct, then fast. Read the [architecture](docs/ARCHITECTURE.md) and the [safety playbook](docs/PLAYBOOK.md) before larger changes.

Every other document is on [the map of `docs/`](docs/README.md), with what it is for and when to read it.

## Set up

Requirements: Node.js 20.19+ (CI uses 22), npm, and Docker (or Colima) for the local Supabase stack. The [Supabase CLI](https://supabase.com/docs/guides/cli) is needed for website and database work; CI pins the version in `.github/workflows/ci.yml`, so use the same one when you regenerate `packages/db`.

```bash
git clone https://github.com/pirdehi/xomoni.git
cd xomoni
npm install            # also installs the git hooks (.githooks)
```

- Extension: `npm run build -w @xomoni/extension`, then load `apps/extension/dist` in `chrome://extensions`. See [apps/extension/README.md](apps/extension/README.md).
- Website: `supabase start`, copy `apps/web/.env.example` to `apps/web/.env.local`, then `npm run dev -w @xomoni/web`. See [apps/web/README.md](apps/web/README.md).

## The quality gate

`npm run verify` runs everything CI checks, in this order, and stops at the first failure:

| Step | Command | Fails when | CI part |
| --- | --- | --- | --- |
| Formatting | `npm run format:check` | Code isn't formatted by Prettier (`npm run format` fixes it) | `checks` |
| Lint and code documentation | `npm run lint` | Lint errors, or an exported symbol without a doc comment | `lint` |
| Types | `npm run typecheck` | TypeScript errors in any workspace | `checks` |
| Architecture | `npm run arch` | An import breaks a rule in `.dependency-cruiser.cjs` | `checks` |
| Documentation | `npm run docs:check` | A unit has no README, the architecture doc is out of date, an ADR is malformed, a link is broken, an env var is undocumented, a file at the root of `docs/` isn't a listed living document (reports go in `docs/reports/<yyyy-mm>/`), or [the map](docs/README.md) misses a living document or a folder | `checks` |
| README from the feature registry | `npm run readme:check` | `README.md` or `README.fa.md` differs from what [`docs/features.json`](docs/features.json) would write (`npm run readme` fixes it), the registry is invalid, or an issue under *Added* in `CHANGELOG.md` belongs to no feature and to no exemption with a reason ([below](#the-feature-registry)) | `checks` |
| Test presence | `npm run tests:check` | A source file is imported by no test and is not listed as exempt with a reason ([docs/TESTING.md](docs/TESTING.md)) | `checks` |
| User scenarios | `npm run scenarios:check` | A file in `docs/scenarios/` has fewer than 20 scenarios, a category under its minimum or more than 3 manual ones, or a scenario's Playwright test is missing, skipped or without its `@task-<issue>` tag ([docs/scenarios/README.md](docs/scenarios/README.md)) | `checks` |
| Sky material: no banned defaults | `npm run sky:check` | The website's CSS Modules or `makeStyles` files add a banned font (Inter, Geist, Roboto, Fraunces, Instrument Serif or Sans, Space Grotesk), glass (`backdrop-filter`), a pill or a radius of 8, 12, 16 or 24 px beyond `tooling/sky-defaults-baseline.json`, or that baseline still counts a use that is gone (it only shrinks: `node tooling/check-sky-defaults.mjs --update`) ([ADR-0064](docs/adr/0064-sky-material-xomonis-own-design-system.md)) | `checks` |
| Tooling tests | `npm run test:tooling` | A test of the repository's own scripts fails (`node --test 'tooling/*.test.mjs'`), or [docs/STORE-LISTING.md](docs/STORE-LISTING.md) no longer matches the manifest or the stores' limits, or an icon no longer matches its drawing in `apps/extension/scripts/icon.mjs` ([ADR-0035](docs/adr/0035-xomoni-has-its-own-mark.md)) | `checks` |
| No remote code | `npm run remote-code:check` | The extension's build runs code from a string (`eval`, `new Function`) or loads it from another site, or its CSP would let it ([docs/STORE-LISTING.md](docs/STORE-LISTING.md#6-no-remote-code)) | `checks` |
| Release dry run | `npm run release:dry-run` | The extension's versions disagree, `CHANGELOG.md` has no section for its version, or the zip doesn't package ([docs/RELEASING.md](docs/RELEASING.md)) | `checks` |
| Store build dry run | `npm run store:dry-run` | The store build doesn't build, holds remote code, or doesn't package beside the zips; it then rebuilds the default build, so `apps/extension/dist` stays the one you load | `checks` |
| Unit tests and coverage, one step per workspace | `npm run test -w <workspace>`, each workspace's own `test` script, as `npm test` runs them all | A test fails, or coverage drops below the workspace's threshold | `web-unit` for `apps/web`, `unit` for the others |
| Website build | `npm run build -w @xomoni/web` | `next build` fails: a type error anywhere in the website, its end-to-end tests included, or a page that can't be built | `checks` |
| No server secret in the browser bundle | `node tooling/check-browser-bundle.mjs` | The website's browser bundle holds a server secret's name or value (#421) | `checks` |

The website's two steps run with the public placeholders CI uses (`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` and the rest, `WEB_BUILD_ENV` in [`tooling/verify-changed-lib.mjs`](tooling/verify-changed-lib.mjs)); they override your shell's and `apps/web/.env.local`'s values for those names. The build is the slowest step, a few minutes on a busy laptop.

CI's `verify` runs exactly these steps on every pull request, each once, in four parts side by side (#662): the jobs `verify (checks)`, `verify (lint)`, `verify (unit)` and `verify (web-unit)` each run `npm run verify -- --group <part>`, the group of steps in the last column, and the gate `verify`, which branch protection requires, passes only when all four did. The groups are in [`tooling/verify-suite-lib.mjs`](tooling/verify-suite-lib.mjs); its test fails when a step is in no group or in two, and `tooling/workflows.test.mjs` when CI's parts and the groups differ. `npm run verify -- --group lint` runs one part on your computer. Besides `verify`, `build-site` builds the website once for the browser tests (#590), and CI runs the database checks (Row Level Security tests, types drift) and the end-to-end tests, and `main` only accepts pull requests with green CI.

### Before every push: the fast mode

`git push` runs `npm run verify:changed` first (`.githooks/pre-push`), the fast mode of the same gate (`node tooling/verify.mjs --changed`). It checks what the push can break, scoped to the files changed since the merge base with `origin/main`, uncommitted and untracked files included ([`tooling/verify-changed-lib.mjs`](tooling/verify-changed-lib.mjs)):

| Step | In the fast mode |
| --- | --- |
| Formatting | Prettier on the changed files; every file when `.prettierrc.json` or `.prettierignore` changed |
| Lint and code documentation | ESLint, `--max-warnings=0`, on the changed scripts; the whole repository when `eslint.config.mjs` changed |
| Types | `tsc` for each workspace a change reaches: the one it touches, deleted files included, and the apps that use a changed package; every workspace when `tsconfig.base.json` changed |
| Architecture, documentation, README, test presence, user scenarios | Always, all of it: they are quick |
| Tooling tests | All of them when anything under `tooling/` or `.github/` changed; else only those that read a changed file (the table in the lib), such as `store-listing.test.mjs` for `docs/STORE-LISTING.md`. The look for a store key in every tracked file runs on every push |
| No remote code, release and store build dry runs | When the extension, a package it bundles, the checks, the release scripts or `CHANGELOG.md` changed |
| Unit tests | Per workspace, `vitest related --run` on its changed files and those of the packages it uses, without coverage; its whole suite, still without coverage, when its `package.json`, `tsconfig`, Vite or Vitest settings or its tests' setup file changed |
| Website build, no server secret in the browser bundle | Never in the fast mode (#672): CI's `build-site` builds the site and checks its bundle on every pull request, and `npm run verify` (or `XOMONI_FULL_VERIFY=1 git push`) runs both here. Skipped: "left to CI (build-site)" |

A change to `package.json` or `package-lock.json`, or a checkout with no `origin/main` to compare with, runs the full suite instead. A push of documents only takes seconds. The summary lists each step with its time, and each skipped step with the reason.

`npm run verify` stays the full suite; run it yourself before a large change, and `XOMONI_FULL_VERIFY=1 git push` makes the hook run it. `XOMONI_VERIFY_BASE=<ref>` compares with another branch than `origin/main`, such as the one a stacked branch starts from. What the fast mode can miss, CI catches: a type-aware lint error in a file you didn't change, a test that imports nothing you changed, or coverage below a threshold ([docs/TESTING.md](docs/TESTING.md#local-and-ci-checks)).

The end-to-end tests need Docker, so they are not part of `verify`. Run them before pushing auth or database changes, and a task's user scenarios when you change what it does:

```bash
supabase start
npm run test:e2e -w @xomoni/web
npm run test:e2e -w @xomoni/web -- --grep @task-299   # one task's scenarios
npm run test:e2e:extension -w @xomoni/web             # the extension in a real browser: no Docker needed
```

### One heavy run at a time on your computer

Several sessions and agents often share one laptop. Two heavy runs at once (a full `vitest --coverage` beside a Playwright run) once pushed a 10-core machine's load to about 24: tests timed out that pass alone, and an hour's work took two. So a heavy run first takes a lock that every checkout and worktree on the computer shares ([`tooling/heavy-lock.mjs`](tooling/heavy-lock.mjs), #649):

| Heavy run | Where it takes the lock |
| --- | --- |
| `npm run verify`, the full suite (also `XOMONI_FULL_VERIFY=1 git push`, and `verify:changed` when it falls back to the full suite), or one of its groups (`npm run verify -- --group <part>`) | `tooling/verify.mjs` |
| The website's and the extension's browser tests, however you start them (`npm run test:e2e`, `npx playwright test`, `-c playwright.extension.config.ts`) | Their Playwright configs, in the runner (not in `--list`, `--ui` or the workers) |
| `next build` (`npm run build -w @xomoni/web`) | [`tooling/heavy-run.mjs`](tooling/heavy-run.mjs), which runs any command under the lock |

- **Waiting.** While another run holds it, yours waits in a queue, first come first served, and says who holds it: `heavy-run: npm run verify (the full suite) waits for the website browser tests (pid 4242, in …/xomoni, since 14:02:11).` It looks again every two seconds; Ctrl-C leaves the queue.
- **A holder that died.** The lock names its holder's process. When that process is gone (a crash, `kill -9`, a closed terminal), the next run frees the lock and goes on. A run that hangs keeps it: stop it, and the queue moves.
- **Inside a heavy run.** The build Playwright's web server starts, and its workers, inherit the holder's token (`XOMONI_HEAVY_LOCK_HELD`) and go ahead.
- **Where.** `~/.cache/xomoni/heavy-run` (`$XDG_CACHE_HOME/xomoni/heavy-run`; `XOMONI_HEAVY_LOCK_DIR` for another folder). If it can't be made, the run says so and goes ahead without the lock.
- **In CI and on Vercel** (`CI` or `VERCEL` set) the lock does nothing: each job has a computer of its own.
- **Vitest's workers.** `npm run verify` and `verify:changed` give Vitest half the computer's cores (`VITEST_MAX_WORKERS`), unless you set it; the website's and the extension's Vitest configs already ask for half. `verify:changed`, the pre-push hook, is light and takes no lock.

`node tooling/heavy-run.mjs <command>` runs anything else heavy the same way, such as `node tooling/heavy-run.mjs npm test -w @xomoni/web`.

## Making a change

1. Open or pick an issue. Each phase is a [milestone](https://github.com/pirdehi/xomoni/milestones); the plan itself lives in the product console ([ADR-0067](docs/adr/0067-the-plan-lives-in-the-product-console.md)).
2. Branch from `main`.
3. Keep to the architecture: put code in the right layer, and let `npm run arch` tell you when you didn't.
4. Document as you go:
   - a TSDoc comment on every export: what it is for and anything non-obvious;
   - the unit's README when its responsibility, files or dependencies change;
   - `docs/ARCHITECTURE.md` and an ADR when you add a unit, a rule or make a design decision;
   - `apps/web/.env.example` for every new environment variable;
   - [`docs/features.json`](docs/features.json) for a change people can see: add the feature, or change its entry, in English and Persian, then run `npm run readme` ([the feature registry](#the-feature-registry)).
5. Add or update tests on both sides, as [docs/TESTING.md](docs/TESTING.md) describes: a backend test (rule, use case, engine step or database policy) and a frontend test (the component the person uses), with the failure and security cases. Security rules (Row Level Security, redirects, auth errors) get tests that prove the negative case too.
6. When the change is user-facing (below), in the same pull request:
   - add a line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) that says what changes for people;
   - add the task's user scenarios in `docs/scenarios/<issue>-<slug>.md`: at least 20, across the nine categories, each proven by a Playwright test whose title starts with the scenario's id and that carries `@task-<issue>` ([docs/scenarios/README.md](docs/scenarios/README.md)). A fix to an existing feature adds its scenario to that feature's file (ADR-0038). This applies to pull requests opened from 2026-11-22 on. Since [ADR-0068](docs/adr/0068-publish-first-test-after.md) (publish first, test after) they may follow the merge, in a later pull request: `pr-policy` warns and lets it merge.
7. Run `npm run verify` (or let the pre-push hook run the fast mode), push, and open a pull request. Link its task in the description: `Closes #N` (or `Fixes #N`, `Resolves #N`) when it finishes the issue, `Part of #N` when it is one step of it. Fill in the template's safety checklist. Then arm auto-merge at once, `gh pr merge <n> --squash --auto`: every pull request merges the moment its required checks pass (the default since 2026-12-14; [docs/DELIVERY.md](docs/DELIVERY.md)). Keep work in progress as a draft, which can't be armed.
8. Put the issue in its phase's milestone. Merging the pull request closes the issue; there is no roadmap file to tick.

**User-facing** means a change to what a person sees or does: xomoni.com's pages, layouts and components (`apps/web/src/app/` except its route handlers, `apps/web/src/modules/*/ui/`, `apps/web/src/shared/ui/`, `apps/web/public/`), and in the extension the dashboard (`apps/extension/dashboard.html`, `apps/extension/src/ui/`), what runs in the X page (`apps/extension/src/content/`, `apps/extension/src/inject/`), and the manifest and icons (`apps/extension/public/`). Tests and docs never are. The exact list is `USER_FACING` in [`tooling/pr-policy-lib.mjs`](tooling/pr-policy-lib.mjs).

**Exemptions** take a label and a reason, written in the description on a line of its own. Reviews look at every one.

- `no-changelog`, with a line `No changelog: <why>`: for a change no one would notice, such as a refactor or a typo.
- `no-scenarios`, with a line `No scenarios: <why>`: for a change to no behavior a person can see.

Dependabot's pull requests need no task link.

Commit messages: one imperative summary line under ~72 characters ("Add password reset"), then a blank line and the why, if useful.

### Pull request checks

How long a change takes to reach xomoni.com, where the time goes and how to keep it short (push once, keep pull requests small, one CI at a time per change): [docs/DELIVERY.md](docs/DELIVERY.md).

Besides CI's `verify`, `database`, `e2e` and `e2e-edge` (Edge; on a pull request, `e2e` runs no browser test unless it carries the `e2e` label, and then only those your changes can affect; after the merge `main` runs those in Chromium and Edge, [ADR-0055](docs/adr/0055-faster-ci-changed-areas-edge-on-main-merge-queue.md), [ADR-0068](docs/adr/0068-publish-first-test-after.md); `build-site` builds the website for every change that reaches it, and checks its browser bundle, #649), every pull request runs [`pr-policy.yml`](.github/workflows/pr-policy.yml). Both of its checks run again when you push, edit the description or change the labels, and `pr-policy` prints how to fix each problem it finds.

| Check | Fails when | Fix |
| --- | --- | --- |
| `pr-policy`: task link | The description has no `Closes #N`, `Fixes #N`, `Resolves #N` or `Part of #N`. A link inside an HTML comment doesn't count. | Add the line |
| `pr-policy`: changelog | A user-facing file changed, but `CHANGELOG.md` didn't | A line under `## [Unreleased]`, or the `no-changelog` label |
| `pr-policy`: scenarios (a warning) | A user-facing file changed, and no `docs/scenarios/*.md` was added or changed. It warns and passes ([ADR-0068](docs/adr/0068-publish-first-test-after.md)). | The scenarios, here or in a later pull request, or the `no-scenarios` label |
| `pr-policy`: reasons | `no-changelog` or `no-scenarios` is set, but no line starts with `No changelog:` or `No scenarios:` and a reason | Write the reason, or remove the label |
| `dependency-review` | The pull request adds a dependency, or a version of one, with a known high or critical vulnerability | Choose a version without it, or another package |

### When main is red

Every night, [`nightly.yml`](.github/workflows/nightly.yml) runs the full CI and `npm audit` on `main` (#343). When it fails, it opens one issue, *Nightly run failing*, labelled `nightly`, and closes it after the next green night. While it is open, fix `main` first: every pull request, and the next release, would meet the same failure. To check a fix before the next night, run it by hand from *Actions › Nightly › Run workflow*.

Browser tests run after the merge ([ADR-0068](docs/adr/0068-publish-first-test-after.md)), so their failures show on `main`: CI's failure there opens the issue *Main failing after a merge* (label `main-red`), and `e2e-edge` says *Edge failed on main after the merge*. Re-run the failed parts. If they fail again, fix it next, before new work; if they pass, the test is flaky: note it in that issue, with the test and its error. For a risky change (sign-in, the database, the extension's actions on X), add the `e2e` label before you push, to run its browser tests before the merge.

## TypeScript

The rules are in [ADR-0016](docs/adr/0016-strict-typescript-and-type-aware-lint.md) and enforced by `npm run verify`. In short:

- Every workspace extends [`tsconfig.base.json`](tsconfig.base.json): `strict`, `noUncheckedIndexedAccess`, no unused code, no implicit returns or fallthrough. Add only runtime options (`lib`, `jsx`, `types`) to a workspace's own `tsconfig.json`.
- No `any`. Data from outside (X's responses, archive files, messages, storage) is `unknown` until a check narrows it; in the extension, read it with `src/shared/json.ts`.
- No non-null assertions (`!`) and no casts that hide a missing check. Narrow with a condition, give a default, or fail with a clear error. Tests may use `!`.
- Every promise is awaited, returned, or marked `void` on purpose with its errors handled.
- Every `switch` over a union handles every case.
- No `eslint-disable`, `@ts-ignore` or `@ts-expect-error`. If a rule is wrong for some code, change it in `eslint.config.mjs` with a comment and an ADR.

## Releases

The extension ships as a zip on GitHub Releases from a version tag; [docs/RELEASING.md](docs/RELEASING.md) has the steps. Every pull request that changes what people see adds a line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md); the `pr-policy` check holds it ([above](#pull-request-checks)). An issue it names under *Added* needs its feature in `docs/features.json`.

## The feature registry

[`docs/features.json`](docs/features.json) lists everything Xomoni does, most important first within each area (#337). The feature list and the status in [README.md](README.md) and [README.fa.md](README.fa.md) are written from it, between `<!-- BEGIN GENERATED: … -->` and `<!-- END GENERATED: … -->`. Never edit those blocks by hand: change the registry and run `npm run readme`. Everything outside them is written by hand.

| Field | What it holds |
| --- | --- |
| `id` | A kebab-case name, unique: `keep-rules`. |
| `area` | `extension`, `website`, or `both` when it needs the extension and xomoni.com together. The README lists each area under its own heading. |
| `status` | `shipped`, or `preview` while it waits on something outside the code, such as the stores listing Xomoni. |
| `since` | The first version that shipped it (`0.4.0`), or `unreleased` while it is only under `[Unreleased]`. The release stamps it ([releasing](docs/RELEASING.md)). |
| `issues` | The issues that built it. Every issue under *Added* in `CHANGELOG.md` belongs to a feature, or to `notFeatures` with a reason. |
| `scenarios` | Its scenarios file, `docs/scenarios/<issue>-<slug>.md`, for one of its issues. Only the features in `LEGACY_FEATURES` (`tooling/readme-lib.mjs`), which shipped before scenarios were required, may have `null`, until #345 writes theirs. |
| `en`, `fa` | `title` and `summary`, one line each. English plain and short; Persian fluent, in the tone of `README.fa.md`, not a word-for-word translation. |

`npm run readme:check`, part of `npm run verify`, fails when a README differs from the registry, the registry is invalid, or it disagrees with `CHANGELOG.md`.

## Database changes

```bash
supabase migration new <name>        # write SQL; start the file with a comment explaining it
supabase db reset                    # re-apply all migrations locally
npm run gen -w @xomoni/db            # regenerate packages/db types
```

Every table needs Row Level Security policies. Never put X content (post text, likes) or credentials in the database ([ADR-0004](docs/adr/0004-x-data-stays-local.md)).

## Rules that are not up for debate

These protect the people who use Xomoni. Pull requests that weaken them are closed ([ADR-0003](docs/adr/0003-no-credentials-no-evasion.md), [issue #47](https://github.com/pirdehi/xomoni/issues/47)):

- Never forge X's headers, solve captchas, use proxies, spoof fingerprints or hide automation.
- Never ask for, store or read X passwords or session cookies.
- Never act on an item that can't be verified. If in doubt, don't delete.
- The website never starts deletions ([ADR-0006](docs/adr/0006-website-is-view-only.md)).
- No secrets in the repository: use `env(…)` in `supabase/config.toml`, `.env.local`, or Vercel settings.

## Conduct and security

Be kind; see the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), not in public issues.
