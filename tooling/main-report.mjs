// The report after a CI run on main (ADR-0068, publish first, test after), run by .github/workflows/main-report.yml
// whenever CI or the nightly run ends on main; anyone can run it with the variables below set.
//
//   RUN_WORKFLOW=CI RUN_EVENT=push RUN_CONCLUSION=failure RUN_BRANCH=main RUN_ID=<id> RUN_SHA=<sha> \
//     node tooling/main-report.mjs
//
// Pull requests run no browser test before the merge, so main is where a failure shows up. CI failing on a push to main
// opens the issue "Main failing after a merge", labelled `main-red`, or comments on it when it is already open, with the
// failed jobs. A green nightly run, which tests everything, closes it. Anything else changes nothing. The first time it
// opens the issue, it creates the `main-red` label.
//
// RUN_* describe the run that ended (GitHub's `workflow_run` event). `gh` reads its token from GH_TOKEN and the
// repository from GH_REPO, both from the environment: neither is ever put on a command line or printed. Node's
// built-ins only, so the job that runs it installs nothing and runs no dependency's code.
import { execFileSync } from 'node:child_process';
import {
  MAIN_LABEL,
  MAIN_TITLE,
  greenComment,
  mainIssueBody,
  mainStillFailingComment,
  openNightlyIssues,
  plan,
  runFromEnv,
} from './nightly-lib.mjs';

/** Runs `gh` with `args`, never through a shell, and returns what it printed. Throws when it fails. */
function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 });
}

/** The first line of what a failed `gh` said, for an annotation. */
function why(error) {
  return String(error.stderr || error.message || error)
    .trim()
    .split('\n')[0];
}

/** Stops with `message` as an error annotation on the run. */
function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

const env = process.env;
const { RUN_WORKFLOW: workflow, RUN_EVENT: event, RUN_CONCLUSION: conclusion, RUN_BRANCH: branch } = env;
const { run, problem } = runFromEnv({
  GITHUB_SERVER_URL: env.GITHUB_SERVER_URL,
  GITHUB_REPOSITORY: env.GITHUB_REPOSITORY,
  GITHUB_RUN_ID: env.RUN_ID,
  GITHUB_SHA: env.RUN_SHA,
  GITHUB_REF: 'refs/heads/main',
});
if (problem) fail(problem.replace('GITHUB_RUN_ID', 'RUN_ID').replace('GITHUB_SHA', 'RUN_SHA'));
if (branch !== 'main') {
  console.log(`::notice::The run was on ${branch || 'no branch'}, not main. The issue is left as it is.`);
  process.exit(0);
}

const red = workflow === 'CI' && event === 'push' && conclusion === 'failure';
const greenNight = workflow === 'Nightly' && conclusion === 'success';
if (!red && !greenNight) {
  console.log(`${workflow ?? 'A run'} (${event ?? '?'}) ended ${conclusion ?? '?'}: nothing to report.`);
  process.exit(0);
}

let issues;
try {
  issues = JSON.parse(gh(['api', `repos/{owner}/{repo}/issues?labels=${MAIN_LABEL}&state=open&per_page=100`]));
  if (!Array.isArray(issues)) throw new Error('GitHub did not answer with a list of issues');
} catch (error) {
  fail(`Couldn't read the main-red issues with gh: ${why(error)}`);
}
const open = openNightlyIssues(issues, { title: MAIN_TITLE, label: MAIN_LABEL });
const date = new Date();

try {
  if (greenNight) {
    for (const issue of open) {
      gh(['issue', 'close', String(issue.number), '--reason', 'completed', '--comment', greenComment({ run, date })]);
      console.log(`Green night: closed #${String(issue.number)}`);
    }
    if (!open.length) console.log('Green night: no main-red issue is open.');
    process.exit(0);
  }

  // The failed jobs, for the issue. Without them the issue still opens, pointing at the run.
  let jobs = [];
  try {
    const listed = JSON.parse(gh(['api', `repos/{owner}/{repo}/actions/runs/${env.RUN_ID}/jobs?per_page=100`]));
    jobs = (listed?.jobs ?? [])
      .filter((job) => job?.conclusion === 'failure' || job?.conclusion === 'timed_out')
      .map((job) => ({ job: String(job.name), result: String(job.conclusion) }));
  } catch (error) {
    console.error(`::warning::Couldn't list the run's jobs: ${why(error)}`);
  }

  const next = plan('red', open);
  if (next.action === 'open') {
    try {
      gh(['label', 'create', MAIN_LABEL, '--color', 'D93F0B', '--description', "Main's CI failed after a merge"]);
    } catch (error) {
      if (!/already exists/i.test(why(error))) console.error(`::warning::Couldn't create the label: ${why(error)}`);
    }
    const url = gh([
      'issue',
      'create',
      '--title',
      MAIN_TITLE,
      '--label',
      MAIN_LABEL,
      '--body',
      mainIssueBody({ jobs, run, date }),
    ]);
    console.log(`Main failed after a merge: opened ${url.trim()}`);
  } else {
    gh(['issue', 'comment', String(next.issue.number), '--body', mainStillFailingComment({ jobs, run, date })]);
    console.log(`Main failed after a merge: commented on #${String(next.issue.number)}`);
    if (next.extra.length) {
      const others = next.extra.map((issue) => `#${String(issue.number)}`).join(', ');
      console.error(
        `::warning::More than one main-red issue is open: ${others} too. Keep #${String(next.issue.number)}.`,
      );
    }
  }
} catch (error) {
  fail(`Couldn't update the main-red issue with gh: ${why(error)}`);
}
