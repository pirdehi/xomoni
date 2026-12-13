# From a commit to xomoni.com

How a change reaches the live site: each stage, where it runs, how long it takes, what it gates, and the rules that keep the whole path short. The CI jobs themselves are described in [TECHNICAL.md §11](TECHNICAL.md#11-cicd), the gates in [QUALITY-GATES.md](QUALITY-GATES.md), and the decisions behind them in [ADR-0055](adr/0055-faster-ci-changed-areas-edge-on-main-merge-queue.md) and [ADR-0068](adr/0068-publish-first-test-after.md) (publish first, test after: since 2026-12-14 the browser tests and the scenarios follow the merge).

## The path

```text
 commit ─▶ git push ─▶ pre-push hook (verify:changed)                         seconds to ~1 min
                │
                ▼
          pull request ─▶ CI on GitHub (verify, database, build-site, e2e)     ~5 min: no browser test unless labelled e2e (ADR-0068)
                │       └▶ Vercel preview of the branch (website changes)       ~1–2 min
                ▼
          review: the code, and for a visual change the preview               people's time
                │
                ▼
          squash merge to main ─▶ Vercel production build                     ~0.5–2 min ─▶ live on xomoni.com
                               └▶ CI on main: what the merge can affect,       minutes, gates nothing; a failure opens
                                  both browsers                                the main-red issue (main-report.yml)
                                                    ▼
                                  nightly: full CI + audit, an issue while red; green closes main-red
```

**Vercel is not the slow part.** Measured on every `main` commit from 2026-12-09 to 2026-12-11 (the *Vercel* commit status): production was ready 30 seconds to 2 minutes after the merge. A commit that changes nothing the website is built from (`apps/web/`, `packages/`, the root package files, `tsconfig.base.json`) is skipped by `apps/web/vercel.json`'s `ignoreCommand`, which compares with the branch's last deployed commit (#654). Nothing on Vercel waits for GitHub's checks: **a merge is a deploy**.

So the time from "the code is ready" to "it is live" is almost all spent before the merge: the pull request's CI, the queue in front of it, and any round that has to run again.

## Where the time goes

Measured on 2026-12-11 (runs 48716720701, 48718835949, 48719995660, 48724939264):

| Stage | Typical | Worst seen | What decides it |
| --- | --- | --- | --- |
| Pre-push hook | 6 s (docs) to ~1 min (website file) | 48 min | `verify:changed` on the changed files; the full suite only for `package.json` or the lockfile. Slow only when the laptop is overloaded. |
| Waiting for a runner | 0 | 21 min per job | The account runs **20 jobs at once**, across every workflow and pull request. |
| `verify` | ~4 min (target under 5) | 9.5 min before #662 | The full local gate in four parts side by side (#662): `checks` (formatting, types, the quick checks, tooling tests, the extension and its packaging, the website's build), `lint`, `unit` (the extension's and the packages' unit tests) and `web-unit` (the website's, 3–3.5 min, the slowest part), behind the gate `verify`, which needs a runner of its own for a few seconds. Runs beside the browser tests, never in front of them. |
| `build-site` | ~1.5 min | — | The website's production build, once for every website shard (#590). |
| `database` | ~2 min, or a few seconds | — | Its checks run only when the pull request changes what they read (#665); the gate otherwise passes at once. |
| One browser-test shard | ~7 min (website), 12–15 min (extension) | 25 min | Setup 72–85 s (website) or 30–50 s (extension) since #665, about 2 min before: see below. Then the tests: a website shard's about 5 minutes on three workers since #651 (12.5–15.3 minutes on one before). |
| Vercel preview | 1–2 min | — | Only when the website changed. |
| Vercel production | 0.5–2 min | — | After the merge. |

A website pull request asks for `verify`'s four parts and its gate, `database`, `changes`, `build-site`, the browser-test parts its change needs, and the gates. `pr-policy`, `dependency-review` and CodeQL add a few short ones. Since #664 the parts are sized to the change: a pull request runs only the spec files its change can affect (the `changes` job's summary lists them and why), in as many parts as their recorded time needs at about 4.5 minutes each, up to the suite's thirteen (website, three workers each since #651) or three (extension). A change to one page's module typically runs 1 to 4 parts; a change to what every page goes through (the root layout, `src/shared/`, `proxy.ts`, a package, the lockfile) still runs the whole suite. Before #664, every website change ran all eight website shards.

### A shard's setup (#665)

From the job's start to its first test: before #665, website shards 103–161 s, extension shards 42–66 s (run 48731538378); since, website 72–85 s (one at 104 s), extension 31–49 s (run 48762109327).

| Step | Before | Since #665 |
| --- | --- | --- |
| `npm ci` | 16–28 s | 5–12 s: `node_modules` restored from the cache `build-site` keeps per lockfile and Node; `npm ci` only without it |
| `supabase start` | 60–85 s: 17 s pulling six images from Docker Hub, 20 s starting Postgres, 15 s pulling `storage-api` alone for its migrations, 12 s starting the containers | About 70 s, started in the background right after the checkout, beside the install, the build's download and Chromium's, with `storage-api` pulled beside the other images; the tests wait for it 7–26 s after the rest is ready. Caching the images was slower than pulling them: 105–117 s per shard instead of 82–94 s (ADR-0055, decision 22) |
| Chromium | 14–30 s (cached since #649, `install-deps` from apt) | Unchanged, beside Supabase's start |
| The build's download | 1–2 s | Unchanged |

`build-site` and `database-checks` restore `node_modules` too, and reach their first step in 10–17 s instead of 37–39 s. The `database` job runs only when the pull request changes what it reads.

### Why pull requests used to wait

Until #660, a push to `main` ran every shard in Chromium **and** Edge at once: about 27 jobs for about 40 minutes, more than the 20 the account can run. Every open pull request's shards then waited 5 to 21 minutes for a runner before starting (in run 48719995660, `e2e (website-5)` waited 16.4 minutes, then ran 16.3). And each merge cancelled `main`'s run still in progress, wasting its work.

Since #660:

- On a push to `main`, at most **6 Chromium parts and 3 Edge parts** run at once. `main`'s run peaks at about 13 jobs and takes about an hour; pull requests keep the rest.
- A new push to `main` **waits** behind the run in progress instead of cancelling it (a later push replaces the waiting one), so every run on `main` finishes and reports.
- The nightly run, a release and a merge queue keep their full width.

### What else made a change slow

Seen on the pull requests of 2026-12-04 to 2026-12-11:

| Cause | Example | Rule |
| --- | --- | --- |
| A new push restarts CI from zero (a pull request's older run is cancelled) | #647: 7 runs, 5 cancelled; #633: 8 runs | Push when the work is done, not after each small fix. Finish the description before the push. |
| Large pull requests | #628 and #629 (71 and 99 files) were open 41 to 44 hours | One task per pull request. A big feature goes in slices that each pass on their own. |
| A flaky test fails a run | #650, #593, #642 | Re-run the failed part once. If it passes, open a flake issue the same day, labelled `bug`; never re-run more than once without one. |
| Several CIs at once | Two pull requests and `main` ask for 40+ jobs | At most two pull requests' CI at a time; don't open proof pull requests in parallel. |
| A step that only CI runs fails after a 25-minute round | #647: the website's build | Run before the push what CI will run for the change; `verify:changed` type-checks the website; its `next build` is left to CI's `build-site` (#672), as building it locally made every push wait ~7 minutes. |
| The laptop overloaded by parallel heavy runs | Load 24 on 10 cores; a 77 s suite took 48 min | One heavy run at a time: `tooling/heavy-run.mjs` and the lock in `npm run verify` and Playwright ([CONTRIBUTING.md](../CONTRIBUTING.md#one-heavy-run-at-a-time-on-your-computer)). Agents don't run the full suites locally: `verify:changed`, push, and let CI prove it. |
| Redesigning after the code is written | 5 redraws of one figure (2026-12-04) | For a visual change, get approval on a sketch or the branch's preview first, then write the tests. |

## The budget

For a website change that is ready, the target is **live in under 10 minutes** with free runners (the wider effort since 2026-12-11: #651, #662, #664, #665; since 2026-12-14, [ADR-0068](adr/0068-publish-first-test-after.md)):

| Step | Budget |
| --- | --- |
| Pre-push hook | 1 min |
| Pull request CI (the slowest part decides) | ~5 min: `verify`'s four parts and `build-site` side by side, no browser test (ADR-0068). With the `e2e` label, ~7 min for a change that reaches a few pages, up to 20 for a whole suite (#664) |
| Review of the preview (visual changes) | people's time |
| Merge to live | 2 min |

A documentation-only pull request runs no browser test and takes about 5 minutes (`verify` decides; about 11 before #662).

**Merge the moment it is green.** The repository allows auto-merge since 2026-12-11, and since 2026-12-14 every pull request is armed as soon as it is opened (the founder's default): `gh pr merge <n> --squash --auto`, and GitHub squash-merges it as soon as its required checks pass, with no one watching for the last check and no approval first, a visual change included. Work in progress stays a draft, which can't be armed. A workflow can't arm it instead: a merge GitHub's own token made would start no CI on `main`, so the run after the merge would never happen.

## Checking where the time went

The queue and the run time of each job of a CI run:

```bash
gh api "repos/pirdehi/xomoni/actions/runs/<run id>/jobs?per_page=100" \
  --jq '.jobs[] | [.name, .created_at, .started_at, .completed_at] | @tsv'
```

`started_at − created_at` is the wait for a runner; `completed_at − started_at` is the job itself. A long wait means too many jobs at once (look at `gh run list --status in_progress` and `--status queued`); a long job, a slow shard (refresh the durations record, [TESTING.md](TESTING.md#running-them)) or a slow setup step.

When Vercel deployed a commit, and how long it took:

```bash
gh api "repos/pirdehi/xomoni/commits/<sha>/statuses" --jq '.[] | select(.context | test("Vercel")) | [.state, .created_at] | @tsv'
```

No *Vercel* status on a `main` commit means the `ignoreCommand` skipped it: nothing the website is built from changed.

## Levers pulled

| Lever | Gain | Cost |
| --- | --- | --- |
| Only the related browser tests on a pull request ([#664](https://github.com/pirdehi/xomoni/issues/664), ADR-0055 decision 17) | A change to one page runs the few spec files that visit it, in parts of about 4.5 minutes, instead of the whole suite's eight shards of 12 to 20: fewer jobs, and the slowest part much shorter | A test that reaches a page only by clicking a link to it, without naming its path, waits for `main`'s full run after the merge. The founder approved the trade-off on 2026-12-11. |
| Publish first, test after ([ADR-0068](adr/0068-publish-first-test-after.md), 2026-12-14) | A pull request's checks take about 5 minutes instead of 11, and never wait on a flaky browser test; `main`'s run after a merge is a few parts, not 32 jobs, so the runners stay free | A broken page can reach xomoni.com; main's run shows it minutes later, as the main-red issue, fixed next. The scenarios may follow the merge. The founder chose this on 2026-12-13, with few users. |

## Levers not pulled yet

| Lever | Gain | Cost |
| --- | --- | --- |
| GitHub Pro for the account | 40 jobs at once instead of 20: the queue mostly disappears | A few dollars a month; the maintainer's call |
| Moving the repository to an organization | GitHub's merge queue (ADR-0055, decision 6) | A new home for the repository, and the maintainer's call |
| Edge only at night | `main`'s run halves | An Edge failure would wait for the night |
