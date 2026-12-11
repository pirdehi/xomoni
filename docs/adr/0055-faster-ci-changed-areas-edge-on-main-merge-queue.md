# ADR-0055: Faster CI: browser tests for the changed areas, Edge on main, no up-to-date rule

- Status: Accepted
- Date: 2026-12-04

## Context

A one-section change to the website took one to three hours to go live in early December 2026 (#563). Of CI's last 40 runs, 20 passed, 11 were cancelled because a newer run superseded them, and 8 failed. The time went to the browser tests:

- Every pull request ran both suites twice, in Chromium (`e2e`) and in Edge (`e2e-edge`): five website shards and five extension shards in each browser, 20 jobs of 13 to 28 minutes. About 95% of each job is running the tests.
- The website's tests run one worker per shard: a shard's flows share one Supabase Auth server and one Mailpit inbox ([`playwright.config.ts`](../../apps/web/playwright.config.ts)). The extension's ran Playwright's default, half the runner's four cores: two workers.
- The "Protect main" ruleset required a branch to be up to date with `main` (`strict`). Each merge made every other open pull request update and run its 30 minutes again.

None of the four gates of [ADR-0037](0037-one-written-gate-for-every-merge-and-release.md) can be weakened to fix this: a change still has to pass the whole suite, in both browsers, before it is released. The question is when each part of it runs. The founder approved this change on 2026-12-04.

## Decision

1. **A pull request runs only the browser tests its changes can affect.** A first job, `changes` ([`tooling/ci-changes.mjs`](../../tooling/ci-changes.mjs), rules in [`tooling/ci-changes-lib.mjs`](../../tooling/ci-changes-lib.mjs)), reads the pull request's changed files with `git diff --name-only <base>...<head>` and decides the matrices of `e2e-parts` and `e2e-edge-parts`:
   - Documentation (anything under `docs/`, and a Markdown file anywhere but under a `fixtures/` folder) runs neither suite.
   - `apps/web/e2e/extension/**` and `apps/extension/**` run the extension's suite.
   - `apps/web/e2e/support/**`, `apps/web/e2e/fixtures/**`, `apps/web/playwright*`, `apps/web/package.json` and `apps/web/tsconfig.json` run both: the extension's specs import those helpers and fixtures too.
   - The rest of `apps/web/**` runs the website's suite.
   - Anything else runs both: `packages/`, `supabase/`, `package-lock.json`, the root's configs, `.github/`, `tooling/`, and any path no rule names. When in doubt, both run.
   - A push to `main`, the nightly run and the release (`workflow_call`) run everything, whatever changed, and so would a merge queue (`merge_group`). So does a pull request whose changed files git can't read.
2. **Edge runs where it decides a release, not on every pull request.** `e2e-edge-parts` runs on a push to `main`, every night and for a release. On a pull request it asks for no part, and `e2e-edge` passes with a note saying where Edge runs.
3. **The gates stay required, and stay strict.** `e2e` and `e2e-edge` are still the checks the ruleset requires. Each passes only when `changes` succeeded and either every part it asked for passed, or it asked for none and the parts were skipped. A failed or cancelled part, a part skipped that was asked for, or a `changes` job that didn't succeed fails the gate.
4. **The extension's tests run four workers per shard on CI**, in three shards instead of five. Nothing in that suite is shared between tests: each launches its own browser with a new profile, x.com is served by routes inside that browser rather than on a port, every file a test writes is in a temporary folder of its own or its output folder, and the global setup's build is only read. The website's tests stay at one worker per shard, in five shards.
5. **No up-to-date rule; `main`'s full run after each merge is the safety net.** The "Protect main" ruleset no longer requires a branch to be up to date with `main` before merging (`strict_required_status_checks_policy: false`, set on 2026-12-04), so a merge no longer restarts every other pull request's run. Every push to `main` runs the whole suite, every shard in Chromium and Edge, so what a pull request skipped, and what two pull requests break only together, shows on `main` right after the merge; the nightly run and the release's full CI follow.
6. **Ready for a merge queue, not using one.** GitHub's merge queue is only for repositories an organization owns, and `pirdehi/xomoni` is a person's: the ruleset refuses the rule. `ci.yml` and `pr-policy.yml` still answer `merge_group`, where the queue would run everything and skip `pr-policy` and `dependency-review` (a skipped job counts as passed; the pull request passed both already). The triggers do nothing until the repository moves to an organization, where turning the queue on needs no workflow change.

7. **The shards are balanced by duration (2026-12-11, #657).** Playwright's `--shard` cuts the list of tests into equal counts in file order. The slow brand-* files sit together in the alphabet, so one website shard took 21 minutes while another took 10, for about 13 minutes of work each. Each part now runs the files `tooling/e2e-shard.mjs` picks: the slowest file first, each to the part with the least time so far, from the per-file durations in `tooling/e2e-durations.json` (refreshed from a CI run's log with `tooling/e2e-durations.mjs`; a new file counts as the median). The files come from the disk, so none is left out, and a part with no file is refused.

## Consequences

- A website-only pull request runs `verify`, `database` and five website shards in Chromium; an extension-only one, three extension shards; a docs-only one, no browser test. Edge's ten jobs leave every pull request.
- A failure that only Edge, or only the other suite, would show, or one two pull requests make only together, is found by `main`'s full run after the merge rather than before it. `main` can then be red until a fix lands: whoever sees it fixes it first, as for a red night. The nightly run still runs everything on `main` (R18), and the release still runs the full CI on its tag (gate 4), so nothing is released with that failure.
- A rule that sends a file to too few suites would let a pull request skip a test it needed until `main`'s run. The rules send any unknown path to both, and `tooling/ci-changes.test.mjs` pins each rule; a new shared folder must be added there.
- Four workers make the extension's runners busier. A timing-sensitive test that turns flaky under that load is a bug to fix in the test, not a reason to lower the workers.
- Updating a branch by hand before merging is no longer needed, unless it conflicts.
- If the repository moves to an organization: add the merge queue to the "Protect main" ruleset (squash, all entries green), and failures stop before `main` again ([quality gates](../QUALITY-GATES.md)).

## Alternatives considered

- **`dorny/paths-filter`:** the repository allows only GitHub's own actions and `supabase/setup-cli`, and a few lines of `git diff` need no third-party code.
- **Path filters on the workflow (`on.pull_request.paths`):** a workflow that doesn't run leaves its required checks pending, so a pull request could never merge. The gates must always report.
- **Dropping Edge, or running it only nightly:** a release could then go out with an Edge failure found only the next night. After every merge, `main`'s run shows it within the hour.
- **More website workers:** the website's flows share one Auth server and one inbox per shard; running them in parallel needs a Supabase per worker or tests rewritten not to share state. Left for later.
- **Keeping `strict`:** each merge would keep restarting every other pull request's run, the cost this decision removes.
- **A merge queue:** the best of both, but GitHub offers it only to organizations' repositories (the ruleset answered `Invalid rule 'merge_queue'`). The workflows are ready for it.

## Amendment, 2026-12-11 (#649, #660)

A website pull request's CI still took 24 to 53 minutes from the push to the last check. Measured on runs 48691682343, 48716720701, 48718835949 and 48719995660:

- each website shard built the site again in Playwright's web server before its tests (#590);
- `playwright install --with-deps` sometimes died in apt (run 48681406963);
- and most of all, the jobs waited for a runner. The account runs twenty jobs at once across every workflow. A push to `main` asked for about 27 (eight website and three extension parts in each of Chromium and Edge, and the rest), for about 40 minutes, so a pull request's parts waited 5 to 21 minutes before they started: in run 48719995660, `e2e (website-5)` waited 16.4 minutes and then ran 16.3. And each merge cancelled `main`'s run still in progress, throwing its work away while it held the runners.

Vercel was not the slow part: `main` is live 30 seconds to 2 minutes after a merge. Decisions 1 to 7 stand; these are added:

8. **The site is built once.** A `build-site` job builds `apps/web` for the browser tests (`playwright.build.config.ts`), with the variables of `apps/web/e2e/support/site-env.ts` for the local stack each shard starts (its API port and the Supabase CLI's fixed publishable key), records them in `.next`, checks the browser bundle for server secrets (moved from `verify`, which no longer builds the website), and uploads `.next` without its cache. The website's shards, in both browsers, start it with `XOMONI_E2E_PREBUILT=1`: Playwright's web server then only runs `next start`, and the config fails at once when the build is missing or its variables differ from the shard's. `build-site` runs only when a website shard does; the shards wait for it, and the extension's go ahead when it is skipped.
9. **Chromium is cached, apt is retried.** `~/.cache/ms-playwright` is cached by Playwright's version; `playwright install-deps chromium` gets three tries. Playwright's container image was not used: the website's shards run the Supabase stack in Docker on the runner, which a job inside a container can't reach as it does now.
10. **Edge stays on `main`, and says so when it fails.** Edge on pull requests that change how the website looks was weighed and left out: the Edge-only failures on `main` until then included flakes (S407-22 passed on a re-run, #650), so pull requests would have met them too. On a push to `main`, a failed `e2e-edge` now says *Edge failed on main after the merge* and what to do: re-run; fix `main` if it fails again; open an issue for the flaky test if it passes.
11. **One heavy run at a time on a developer's computer.** The full `npm run verify`, the browser-test runs and `next build` take a machine-wide lock first (`tooling/heavy-lock.mjs`, [CONTRIBUTING.md](../../CONTRIBUTING.md#one-heavy-run-at-a-time-on-your-computer)); in CI and on Vercel it does nothing.
12. **`main`'s run leaves most runners to pull requests (#660).** Nothing waits for it: Vercel deploys `main` as it merges, and branch protection reads the pull request's run. On a push to `main`, `e2e-parts` takes at most six runners at once and `e2e-edge-parts` three (`strategy.max-parallel`), so the run peaks at about thirteen jobs and finishes later, about an hour, while pull requests keep the rest. The nightly run, a release and a merge queue keep their full width.
13. **A push to `main` no longer cancels `main`'s run in progress (#660).** It waits behind it, pending, taking no runner; a later push replaces the pending one. Every run on `main` now finishes, so a failure shows within the hour even on a day of many merges, where before a merge every 30 minutes cancelled each run before its end.

Not chosen: **GitHub Pro** (40 jobs at once instead of 20, a few dollars a month) would also cut the queue; it is the maintainer's call and changes no file here. **Edge only at night**: it would halve `main`'s run, but an Edge failure would then wait for the night. Making the website's flows independent, so each shard can run several workers on its four cores, is the larger win left for its own issue, [#651](https://github.com/pirdehi/xomoni/issues/651).

## Amendment, 2026-12-11 (#662)

Toward a website change live in under 10 minutes from the push, `verify` was one job of 9.5 minutes (run 48731538378): `npm run verify` step after step, with the unit tests and their coverage taking 335 s (the website's 221 s, the extension's 110 s) and lint 126 s. With the browser-test shards brought toward 5 minutes (#651), it would be the slowest job of a pull request. #656 had made CI's `verify` run exactly `npm run verify`, so a laptop and CI agree; that stays. Decisions 1 to 13 stand; this is added:

14. **`verify` runs in parts, side by side, behind a gate of the same name.** `tooling/verify-suite-lib.mjs` holds the full suite and gives every step one group: `lint` (lint and code docs), `unit` (the extension's and the packages' unit tests with coverage), `web-unit` (the website's) and `checks` (everything else: formatting, types, the quick checks, the tooling tests, the extension's build and packaging, the website's build and bundle check). The unit tests are one step per workspace, each the workspace's own `test` script, as the root's `npm test` runs them, so each keeps its coverage thresholds exactly as before. CI's `verify-parts` runs `npm run verify -- --group <part>` for each group, after `npm ci`, and nothing else; the gate `verify`, which branch protection requires, runs always and passes only when every part passed. `tooling/verify-suite.test.mjs` proves every step is in exactly one group, a step that needs another's output shares its group and comes after it, and a workspace's step fails on a coverage drop; `tooling/workflows.test.mjs` holds the matrix equal to the groups. `npm run verify` with no group is still the whole suite, in the same order, under the heavy-run lock; a group run locally takes the lock too. The release and nightly runs call `ci.yml`, so they get the same parts.

Four parts because three steps can't be cut and are each about as long as everything else together. On the parts' own runners (run 48746629636): lint 164 s, the website's unit tests 201 s, the extension's 150 s, and the rest 156 s. A first try with three parts, the extension's tests in `checks`, ended that part at 305 s, past the target; and any two of the long steps in one part come to about 5 minutes. Each part costs about 30 s of setup and holds one of the account's twenty runners for 3 to 4 minutes. The gate needs a runner too, for a few seconds; when every runner is busy, it waits for one like any job. Not chosen: **Vitest's `--shard` with blob reports merged for coverage** would split the website's tests too, but each workspace's thresholds would then be checked only in a merge job after every shard, one more job in series and one more step that only CI runs; it is the next step if the website's unit tests outgrow the 5-minute target. **One part per step** would take twelve runners for steps of a few seconds.

## Amendment, 2026-12-11 (#664)

Toward a website change live in under 10 minutes from the push ([DELIVERY.md](../DELIVERY.md)), decision 1 picked whole suites: any change under `apps/web/` ran all 71 website spec files in eight shards of 12 to 20 minutes, even one that touched a single page. The founder approved on 2026-12-11 that a pull request runs only the spec files its change can affect, and the full suite runs on `main` after the merge and every night. Decisions 2 to 16 stand; decision 1 is narrowed:

17. **A pull request runs only the spec files its change can affect, in parts sized to them.** The `changes` job reads the import graph of `apps/web` (`tooling/e2e-affected-lib.mjs`: `import`, `export … from`, `import()`, `require()`, CSS `@import`, the `@/` and `@test/` aliases, relative paths; no new dependency) and the App Router's tree:
    - a changed file reaches the files that import it, directly or not; a `page` or `route` it reaches is reached, and a `layout` (or `template`, `loading`, `error`, `not-found`, `default`, an icon) reaches every page in its folder; an intercepting route (`@auth/(.)login`) is the address it shows at;
    - a spec file visits the routes its literals name, in it and in what it uses of the helpers and modules it imports, statement by statement (`page.goto`, `request.get`/`post`, `toHaveURL`, `?next=`; a spec file that calls `signIn` doesn't visit the home page `signOut` lands on); a handler (`route.ts`) is visited through the pages whose modules name it;
    - a spec file runs when it changed, imports a changed file, or visits a reached route; the spec files that name no route run for every change that reaches a page; a unit test runs nothing.

    What the graph can't place runs its suite whole, as decision 1 did: the root layout and what it imports, a slot beside every page, `proxy.ts`, `instrumentation*`, `src/shared/`, `next.config`, a source file that reads `process.env`, every file under `src/` if one loads a module by a computed name, a Playwright config and what it imports, a file the graph has no text for (`public/`, fixtures, a deleted module), a file that reaches no page and no spec file, `apps/extension/`, and everything outside `apps/web` (`packages/`, `supabase/`, the lockfile, root configs, `.github/`, `tooling/`). The extension's suite runs whole for its code: its spec files load the built extension, whose import graph doesn't say which spec exercises what; a change to one of its spec files or helpers runs only the files concerned.

    The number of parts is the selected files' recorded seconds (`tooling/e2e-durations.json`) divided by the workers of a part (`WORKERS` in `tooling/ci-changes-lib.mjs`) and by `PART_SECONDS` (270 s, a part of 4 to 5 minutes), rounded up, at least one and at most the suite's `SHARDS`. The `changes` job writes each part's files into the matrix (`files`), balanced as decision 7 balances them, and the parts pass them to Playwright as `E2E_FILES`: one computation, where before each part ran `tooling/e2e-shard.mjs` itself. Its summary lists each selected file and the changed file that reached it, or why a suite runs whole, and says the rest run on `main` after the merge. A push to `main`, the nightly run, the release and a merge queue run every file in each suite's `SHARDS`, as before; the `e2e` and `e2e-edge` gates keep their rules.

Measured on the repository on 2026-12-11 (`node tooling/ci-changes.mjs --files …`, one worker per website part): a change to the brand book's page runs 8 of the 71 website spec files (6 that visit it, and the 2 that name no page) in 4 parts of about 3 minutes; a change to a brand-book helper under `e2e/support/` runs 3 in 2 parts; the pricing page, 7 in 3 parts; a change to one section of the home page runs the 43 that visit `/` (a sign-out lands there) in the eight, of about 8 minutes instead of 13; a change to a package runs both suites whole.

Consequences:

- A test that reaches a page only by clicking a link, never naming its path, isn't run for a change to that page alone: links between pages are not followed, as the modules' tables of addresses would lead every page to every other. `main`'s run after the merge catches it, within the hour (decision 5). [TESTING.md](../TESTING.md#running-them) asks spec files to name the pages they visit.
- A change that affects a page by a path the graph can't see (a string read from the disk, a flag) is covered by the fallbacks above; a new kind of global file must be added to `GLOBAL` in `tooling/e2e-affected-lib.mjs`, and `tooling/e2e-affected.test.mjs` proves each fallback on the small `apps/web` of `tooling/fixtures/e2e-affected/site.json`.
- The `changes` job checks out `apps/web` too (sparse, no `npm ci`) and reads about 1,100 files in about two seconds.

Not chosen: following links between pages one step (tried: the brand and auth modules' tables of addresses made nearly every page lead to nearly every other, so a one-page change ran the whole suite); Playwright's `--only-changed` (it follows imports of the spec files, not the pages a test visits through the running site); a dependency such as `madge` or `dependency-cruiser`'s API for the graph (`changes` installs nothing, and the graph needs the App Router's rules and the spec files' addresses besides).

## Amendment, 2026-12-11 (#665)

Toward a change live within ten minutes of its push ([DELIVERY.md](../DELIVERY.md)), each browser-test shard spent about two minutes before its first test. On run 48731538378, `e2e (website-1)` did these one after the other: `npm ci` 20 s; `supabase start` 77 s (17 s pulling six images from Docker Hub in parallel, 20 s starting Postgres, 15 s pulling `storage-api` alone for its migrations, 12 s starting the containers); Chromium 14 s from its cache plus apt; the build's download 1 s. And every pull request ran the `database` job, about two minutes, whatever it changed. Decisions 1 to 17 stand; these are added:

18. **A shard's setup runs side by side, with `node_modules` from the cache.**
    - **Supabase first, in the background.** Right after the checkout and the CLI, `supabase start` runs in the background, its output in a file. The install, the build's download and Chromium's run beside it. A step before the tests waits for it (at most five minutes), prints its output, and fails the shard when the start failed. The start command itself is unchanged.
    - **`storage-api` pulled beside the other images.** The background start reads `storage-api`'s image from `supabase services --output-format json` (without a login the CLI prints a table otherwise) and pulls it alongside the rest, from the registry the CLI uses (`SUPABASE_INTERNAL_IMAGE_REGISTRY`). When the name can't be read, the CLI pulls it as before.
    - **The images are pulled, not cached.** Caching them was built and measured on this pull request, then dropped. The `docker save` archive of the seven images is 1.8 GB (1.7 GB in the cache). Restoring it took 12–20 s before the start could begin, and `docker load` came on top. The website shards' setup went from 82–94 s with the pull (run 48749830578) to 105–117 s with the cache (run 48753786370), and saving it took 97 s in the one shard that did. GitHub's runners pull from Docker Hub faster than they restore and load an archive.
    - **`node_modules` comes from the Actions cache.** It is keyed by the runner's OS, Node's exact version and `package-lock.json`. `build-site` saves it right after `npm ci`, before the build can write into it. `database-checks` and the shards restore it and run `npm ci` only without it. The shards start after `build-site`, so they find it even in the run that changed the lockfile. The only dependency with an install script, `esbuild`, writes into `node_modules` only, and the root's `prepare` script does nothing on CI. The `verify` parts (decision 14) still run `npm ci`.
19. **The database checks run when they can find something.** The job is now `database-checks`. The check branch protection requires, `database`, is now its gate, following `e2e`'s pattern: the gate always runs, passes when the checks passed or weren't needed, and fails on a failure, a cancellation, checks skipped that were needed, or no plan. `changes` decides with [`tooling/ci-database-lib.mjs`](../../tooling/ci-database-lib.mjs). A pull request runs the checks when it changes `supabase/`, `packages/db/`, `.github/workflows/ci.yml` (which pins the CLI), the root `package.json` or `package-lock.json` (Prettier formats the regenerated types) or Prettier's config, or when its changed files can't be read. A push to `main`, the nightly run, a release and a merge queue always run them.

Measured on this pull request's runs, from the job's start to its first test:

- A website shard went from 103–161 s (run 48731538378) to 82–94 s with Supabase in the background and `node_modules` cached (run 48749830578), then to 72–85 s with `storage-api` pulled beside the other images (run 48762109327, one shard at 104 s).
- An extension shard went from 42–66 s to 27–49 s.
- `database-checks` and `build-site` reach their first check in 10–17 s instead of 37–39 s.

What is left is Supabase's start (about 70 s, of which about 20 s is Postgres starting and 12 s the containers) and Chromium's system packages from apt (14–39 s). The minute the issue aimed for is not reached while each website shard starts a stack of its own.

Not chosen:

- **Caching Supabase's images** (decision 18).
- **Supabase's images from GitHub's registry (ghcr.io):** a copy of every image to keep in step with each CLI upgrade, for a pull no faster than Docker Hub's from GitHub's runners.
- **Playwright's container image:** decision 9 still holds.
- **A composite action** for the repeated setup: the repository's rules let a workflow use only GitHub's actions, `supabase/setup-cli` and its own workflows. `tooling/workflows.test.mjs` checks that the Edge shards' setup matches the Chromium shards' instead.
