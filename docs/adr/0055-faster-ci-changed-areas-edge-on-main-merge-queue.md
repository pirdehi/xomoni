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
