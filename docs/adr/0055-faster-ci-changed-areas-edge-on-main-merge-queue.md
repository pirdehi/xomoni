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

## Amendment, 2026-12-11 (#665)

Toward a change live within ten minutes of its push ([DELIVERY.md](../DELIVERY.md)), each browser-test shard spent about two minutes before its first test. On run 48731538378, `e2e (website-1)`: `npm ci` 20 s, `supabase start` 77 s (17 s pulling six images from Docker Hub in parallel, 20 s starting Postgres, 15 s pulling `storage-api` alone for its migrations, 12 s starting the containers), Chromium 14 s from its cache plus apt, the build's download 1 s, one after the other. And every pull request ran the `database` job, about two minutes, whatever it changed. Decisions 1 to 13 stand; these are added:

14. **A shard starts Supabase first, in the background.** Right after the checkout and the CLI, `supabase start` runs in the background, its output in a file; the install, the build's download and Chromium's run beside it, and a step before the tests waits for it (at most five minutes), prints its output and fails the shard when it failed. The start itself is unchanged.
15. **Supabase's images come from the Actions cache.** Keyed by the runner's OS, the CLI version and `supabase/config.toml` (the CLI's version picks the images, the config which services start). A shard restores the `docker save` archive and loads it before `supabase start`; without it, or when it doesn't load, the CLI pulls them as before. `e2e (website-1)` saves them, after its tests, when its run had none, and nothing else does, so one run per CLI or config change pays for it.
16. **`node_modules` comes from the Actions cache.** Keyed by the runner's OS, Node's exact version and `package-lock.json`. `build-site` saves it right after `npm ci`, before the build can write into it; `database-checks` and the shards restore it and run `npm ci` only without it. The shards start after `build-site`, so they find it even on the run that changed the lockfile. The only dependency with an install script, `esbuild`, writes into `node_modules` only, and the root's `prepare` script does nothing on CI. `verify` still runs `npm ci` (its own issue, #662).
17. **The database checks run when they can find something.** The job is now `database-checks`, behind a gate named `database`, the check branch protection requires, which follows `e2e`'s pattern: it always runs, passes when the checks passed or weren't needed, and fails on a failure, a cancellation, checks skipped that were needed, or no plan. `changes` decides with [`tooling/ci-database-lib.mjs`](../../tooling/ci-database-lib.mjs): a pull request runs them when it changes `supabase/`, `packages/db/`, `.github/workflows/ci.yml` (which pins the CLI), the root `package.json` or `package-lock.json` (Prettier formats the regenerated types) or Prettier's config, or when its changed files can't be read; a push to `main`, the nightly run, a release and a merge queue always do.

Not chosen: **Supabase's images from GitHub's registry (ghcr.io)**: a copy of every image to keep in step with each CLI upgrade, for a pull no faster than Docker Hub's from GitHub's runners. **Playwright's container image**: decision 9 still holds. **A composite action** for the repeated setup: the repository's rules let a workflow use only GitHub's actions, `supabase/setup-cli` and its own workflows, and `tooling/workflows.test.mjs` checks that the Edge shards' setup matches the Chromium shards' instead.
