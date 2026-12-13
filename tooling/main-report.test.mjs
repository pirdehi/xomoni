// Tests for the report after a CI run on main (ADR-0068): the main-red issue's rules and texts in
// tooling/nightly-lib.mjs, and tooling/main-report.mjs run as .github/workflows/main-report.yml runs it, against a fake
// `gh`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MAIN_LABEL,
  MAIN_TITLE,
  NIGHTLY_LABEL,
  NIGHTLY_TITLE,
  mainIssueBody,
  mainStillFailingComment,
  openNightlyIssues,
} from './nightly-lib.mjs';
import { fakeCommands } from './test-fakes.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'tooling/main-report.mjs');
const SHA = 'c'.repeat(40);
const TOKEN = 'ghs_a-token-that-must-never-show';
const RUN = {
  server: 'https://github.com',
  repo: 'pirdehi/xomoni',
  url: 'https://github.com/pirdehi/xomoni/actions/runs/888',
  commit: `https://github.com/pirdehi/xomoni/commit/${SHA}`,
  sha: SHA,
  ref: 'refs/heads/main',
};
const LIST = ['api', `repos/{owner}/{repo}/issues?labels=${MAIN_LABEL}&state=open&per_page=100`];
const JOBS = ['api', 'repos/{owner}/{repo}/actions/runs/888/jobs?per_page=100'];

/** An issue as GitHub's REST API lists it, by default the open main-red issue. */
function issue(fields = {}) {
  const number = fields.number ?? 40;
  return { number, title: MAIN_TITLE, state: 'open', labels: [{ name: MAIN_LABEL }], ...fields };
}

describe('the main-red issue (ADR-0068)', () => {
  it('counts only open issues with its own title and label, the nightly one apart', () => {
    const issues = [
      issue({ number: 41 }),
      issue({ number: 40 }),
      issue({ number: 42, title: 'Main failing after a merge?' }),
      issue({ number: 43, labels: [{ name: 'bug' }] }),
      issue({ number: 44, state: 'closed' }),
      { number: 45, title: NIGHTLY_TITLE, state: 'open', labels: [{ name: NIGHTLY_LABEL }] },
    ];
    const main = { title: MAIN_TITLE, label: MAIN_LABEL };
    assert.deepEqual(
      openNightlyIssues(issues, main).map((i) => i.number),
      [40, 41],
    );
    assert.deepEqual(
      openNightlyIssues(issues).map((i) => i.number),
      [45],
    );
  });

  it('writes the day, the commit, the failed jobs and the run, with a job name made safe for a table', () => {
    const date = new Date('2026-12-14T09:00:00Z');
    const jobs = [
      { job: 'e2e (website-3)', result: 'failure' },
      { job: 'odd `name` | x', result: 'timed_out' },
    ];
    const body = mainIssueBody({ jobs, run: RUN, date });
    assert.match(body, /^CI failed on `main` after a merge on 2026-12-14 \(UTC\), at \[cccccc\w\]\(/);
    assert.ok(body.includes('| `e2e (website-3)` | failure |'));
    assert.ok(body.includes('| `odd  name    x` | timed_out |'));
    assert.ok(body.includes(`Run: ${RUN.url}`));
    assert.match(body, /first green nightly run of the whole suite closes this issue/);
    assert.match(mainIssueBody({ jobs: [], run: RUN, date }), /GitHub listed no failed job: see the run\./);
    assert.match(
      mainStillFailingComment({ jobs, run: RUN, date }),
      /^Failed again after a merge on 2026-12-14 \(UTC\)/,
    );
  });
});

describe('main-report.mjs (ADR-0068)', () => {
  /** Runs the report for a run that ended as `run` says, with a fake `gh` that lists `open` and follows `rules`. */
  function report({ run = {}, open = [], jobs, rules = [] } = {}) {
    const listedJobs = jobs ?? [
      { name: 'verify', conclusion: 'success' },
      { name: 'e2e (website-3)', conclusion: 'failure' },
      { name: 'e2e-edge (website-1)', conclusion: 'timed_out' },
    ];
    const fakes = fakeCommands(['gh'], {
      gh: [
        ...rules,
        { args: LIST, stdout: JSON.stringify(open) },
        { args: JOBS, stdout: JSON.stringify({ jobs: listedJobs }) },
        { args: ['label', 'create'] },
        { args: ['issue', 'create'], stdout: 'https://github.com/pirdehi/xomoni/issues/99\n' },
        { args: ['issue', 'comment'] },
        { args: ['issue', 'close'] },
      ],
    });
    const result = spawnSync(process.execPath, [SCRIPT], {
      cwd: fakes.dir,
      env: {
        ...fakes.env,
        GITHUB_SERVER_URL: 'https://github.com',
        GITHUB_REPOSITORY: 'pirdehi/xomoni',
        GH_TOKEN: TOKEN,
        GH_REPO: 'pirdehi/xomoni',
        RUN_WORKFLOW: 'CI',
        RUN_EVENT: 'push',
        RUN_CONCLUSION: 'failure',
        RUN_BRANCH: 'main',
        RUN_ID: '888',
        RUN_SHA: SHA,
        ...run,
      },
      encoding: 'utf8',
    });
    const calls = fakes.calls();
    fakes.cleanup();
    return {
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
      calls,
      args: calls.map((c) => c.args),
    };
  }

  const flag = (args, name) => args[args.indexOf(name) + 1];

  it('opens the issue when CI fails on a push to main, with the failed jobs, creating the label first', () => {
    const run = report();
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(
      run.args.map((args) => args.slice(0, 2)),
      [LIST, JOBS, ['label', 'create'], ['issue', 'create']],
    );
    assert.equal(run.args[2][2], MAIN_LABEL);
    const create = run.args[3];
    assert.equal(flag(create, '--title'), MAIN_TITLE);
    assert.equal(flag(create, '--label'), MAIN_LABEL);
    const body = flag(create, '--body');
    assert.ok(body.includes('| `e2e (website-3)` | failure |'));
    assert.ok(body.includes('| `e2e-edge (website-1)` | timed_out |'));
    assert.ok(!body.includes('`verify`'), 'only the failed jobs');
    assert.ok(body.includes('Run: https://github.com/pirdehi/xomoni/actions/runs/888'));
  });

  it('comments on the open issue for another failure, and opens no second one', () => {
    const run = report({ open: [issue({ number: 52 }), issue({ number: 40 })] });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(run.args.at(-1).slice(0, 3), ['issue', 'comment', '40']);
    assert.match(flag(run.args.at(-1), '--body'), /^Failed again after a merge on /);
    assert.match(run.stderr, /::warning::More than one main-red issue is open: #52 too\. Keep #40\./);
  });

  it('still opens the issue, pointing at the run, when the jobs can’t be listed', () => {
    const run = report({ rules: [{ args: JOBS, status: 1, stderr: 'HTTP 403: Resource not accessible' }] });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stderr, /::warning::Couldn't list the run's jobs: HTTP 403/);
    assert.match(flag(run.args.at(-1), '--body'), /GitHub listed no failed job: see the run\./);
  });

  it('closes every open main-red issue when a nightly run of the whole suite passes', () => {
    const run = report({
      run: { RUN_WORKFLOW: 'Nightly', RUN_EVENT: 'schedule', RUN_CONCLUSION: 'success' },
      open: [issue({ number: 40 }), issue({ number: 41 })],
    });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(
      run.args.slice(1).map((args) => args.slice(0, 5)),
      [
        ['issue', 'close', '40', '--reason', 'completed'],
        ['issue', 'close', '41', '--reason', 'completed'],
      ],
    );
  });

  it('does nothing for a green CI, a pull request, a red night or another branch', () => {
    for (const run of [
      { RUN_CONCLUSION: 'success' },
      { RUN_EVENT: 'pull_request' },
      { RUN_CONCLUSION: 'cancelled' },
      { RUN_WORKFLOW: 'Nightly', RUN_EVENT: 'schedule', RUN_CONCLUSION: 'failure' },
      { RUN_BRANCH: 'feat/x' },
    ]) {
      const result = report({ run });
      assert.equal(result.status, 0, JSON.stringify(run));
      assert.deepEqual(result.calls, [], JSON.stringify(run));
    }
  });

  it('refuses an odd run id or commit before calling gh', () => {
    for (const run of [{ RUN_ID: '1; rm -rf /' }, { RUN_SHA: 'main' }]) {
      const result = report({ run });
      assert.equal(result.status, 1, JSON.stringify(run));
      assert.match(result.stderr, /::error::RUN_(ID|SHA) is not/);
      assert.deepEqual(result.calls, []);
    }
  });

  it('fails, saying why, when gh can’t read or update the issues', () => {
    const list = report({ rules: [{ args: LIST, status: 1, stderr: 'HTTP 401: Bad credentials' }] });
    assert.equal(list.status, 1);
    assert.match(list.stderr, /::error::Couldn't read the main-red issues with gh: HTTP 401/);
    const update = report({ open: [issue()], rules: [{ args: ['issue', 'comment'], status: 1, stderr: 'HTTP 502' }] });
    assert.equal(update.status, 1);
    assert.match(update.stderr, /::error::Couldn't update the main-red issue with gh: HTTP 502/);
  });

  it('gives gh the token and repository through its environment only, and never prints the token', () => {
    const run = report();
    for (const call of run.calls) {
      assert.equal(call.token, TOKEN);
      assert.equal(call.repo, 'pirdehi/xomoni');
      assert.ok(!call.args.some((arg) => arg.includes(TOKEN)));
    }
    assert.ok(!`${run.stdout}${run.stderr}`.includes(TOKEN));
  });
});
