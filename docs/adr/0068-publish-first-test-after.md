# ADR-0068: Publish first, test after: browser tests and scenarios follow the merge

- Status: Accepted
- Date: 2026-12-14

## Context

Xomoni has very few users, and the founder wants a change on xomoni.com within minutes of being written (2026-12-13: "the speed of publishing, merging and pushing at its maximum; tests after publishing for now; with so few users we don't need to test everything before release").

Measured on 12 and 13 December 2026 (the report in the founder's Claude Doc "CI/CD and Vercel report", 13 December):

- Vercel puts a merge live in 38 seconds to 3 minutes. It is not the bottleneck.
- A pull request's CI took a median of 11 minutes, almost all of it browser tests (each website part 7 to 9 minutes, each extension part 14 to 17). The other required checks finish within about 5 minutes: `verify`'s four parts (lint, types, unit and component tests) run side by side, and `build-site` takes about a minute.
- Most PRs needed 2 to 4 CI runs before they merged: a newer push cancelled the run, or a flaky browser test failed it.
- Main's run after each merge took about 60 minutes, 40 of them waiting for one of the account's 20 runners, and failed 4 times out of 7.
- `pr-policy` refused a user-facing change without its scenarios file and its 20 browser tests ([ADR-0038](0038-user-scenarios-for-every-user-facing-task.md)), so a page could not ship before its tests were written.

## Decision

Before a merge, only the fast checks gate. The browser tests and the scenarios move after it, and a failure after the merge is recorded where nobody can miss it.

1. **No browser test on a pull request** unless it carries the `e2e` label (`E2E_LABEL` in [`tooling/ci-changes-lib.mjs`](../../tooling/ci-changes-lib.mjs)). With the label, set before a push, it runs the spec files its change can affect, in Chromium, as [ADR-0055](0055-faster-ci-changed-areas-edge-on-main-merge-queue.md) planned them. The `changes` job's note says what the label would run.
2. **The gates before a merge are unchanged in name:** `verify`, `database`, `e2e`, `e2e-edge`, `pr-policy`, `dependency-review` and code scanning. `e2e` now also fails when `build-site` fails. `build-site` runs whenever a change reaches the website, browser tests or not, because Vercel publishes what merges, and the check that no server secret reached the browser bundle (#421) must run before that.
3. **After a merge, main runs the spec files the merged commits can affect**, in Chromium and in Edge. It reads `before` and `after` from the push, never from an expression. A merge it can't read runs both suites whole. It starts from the commit main's previous CI run tested (read with the job's read-only token), not from the push's own `before`, so a merge whose run was replaced while it waited is tested by the next run. Main keeps one run at a time. A release's tag push, the nightly run and a merge queue still run every file in both browsers.
4. **A failed CI on main opens an issue.** [`main-report.yml`](../../.github/workflows/main-report.yml) runs after CI on main (`workflow_run`). It opens the issue *Main failing after a merge*, labelled `main-red`, or comments on it with the failed jobs ([`tooling/main-report.mjs`](../../tooling/main-report.mjs)). The first green nightly run, which tests everything, closes it. A main-red issue is fixed next, before new work.
5. **A missing scenarios file is a reminder, not a failure** (`pr-policy` rule P3). It warns on the run, and the pull request merges. The scenarios and their browser tests follow, in the same PR or a later one. Everything else in ADR-0038 holds: a scenarios file, when written, has its 20 scenarios and their tests, and `scenarios:check` still checks each one.
6. **The release gate is unchanged** ([ADR-0037](0037-one-written-gate-for-every-merge-and-release.md), gate 4). The extension reaches people only through a release, and a release runs the whole suite in both browsers before the maintainer approves it.

## Consequences

- A website pull request's required checks finish in about 5 minutes instead of 11, so it can be live about 6 to 8 minutes after its last push.
- A pull request no longer waits on a flaky browser test, and uses few runners.
- Main's run after a merge is a few parts, not 32 jobs, so it ends in minutes and leaves the runners to pull requests.
- **A broken page can reach xomoni.com.** It shows in main's run a few minutes after the merge, and as an open main-red issue. The fix is a fast forward fix, or a revert, which publishes in minutes too. With few users, this risk was chosen over the wait.
- A test reaching a page only through a click, which the graph can't see, now fails only in the nightly run.
- The scenarios backlog can grow. The README's feature registry still needs a scenarios file per feature ([ADR-0039](0039-the-readme-comes-from-the-feature-registry.md)), and the release gate needs them green.
- Agents must not treat a green PR as tested. The `e2e` label is the way to get proof before a merge for a risky change: the auth flows, the database, the extension's actions on X ([PLAYBOOK](../PLAYBOOK.md)).
- When users grow, this ADR is the one to revisit: put `e2e` back on every pull request (a one-line change in `plan`), and P3 back to a failure.

## Alternatives considered

- **GitHub Pro, for 40 runners.** It shortens main's queue, not a PR's 11 minutes. The founder declined paid plans on 2026-12-11.
- **Drop the browser tests altogether.** They catch faults no unit test does: main's runs in December failed on S544-20 in Edge and S546-11. After the merge they still do, without holding anything up.
- **Keep them on pull requests, but not required.** Agents and people would still wait for them, and they would still take the runners.
- **A merge queue.** GitHub offers it only to organizations' repositories ([ADR-0055](0055-faster-ci-changed-areas-edge-on-main-merge-queue.md)).
