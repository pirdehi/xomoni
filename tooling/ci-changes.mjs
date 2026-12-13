// The `changes` job of .github/workflows/ci.yml (#563, #664, ADR-0055, ADR-0068): decides which browser-test spec files
// the run needs, in how many parts, and writes the matrices of `e2e-parts` and `e2e-edge-parts` to $GITHUB_OUTPUT, each
// part with its files. For a pull request it reads the base, the head and the labels from the event file GitHub writes
// ($GITHUB_EVENT_PATH), never from an expression; for a push to main (GITHUB_REF refs/heads/main), the commits before
// and after the push. It reads the changed files from git and the graph of apps/web from the checkout in the current
// folder; any other event runs everything. The rules are in tooling/ci-changes-lib.mjs and
// tooling/e2e-affected-lib.mjs. It also writes whether `database-checks` runs (#665, tooling/ci-database-lib.mjs).
// Node's built-ins only, so the job needs no `npm ci`.
//
//   GITHUB_EVENT_NAME=pull_request GITHUB_EVENT_PATH=event.json node tooling/ci-changes.mjs
//   GITHUB_EVENT_NAME=pull_request node tooling/ci-changes.mjs --files a.tsx,b.ts   (a plan for these files, locally)
//   GITHUB_EVENT_NAME=pull_request node tooling/ci-changes.mjs --files a.tsx --e2e  (as with the e2e label)
//   GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main node tooling/ci-changes.mjs --files a.tsx  (as after a merge)
//
// Prints the plan. When it can't read the changed files it says why and runs both suites; it fails when it can't
// write its outputs, or when a suite it must run has no spec file.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  E2E_LABEL,
  MAIN,
  lastTested,
  PULL_REQUEST,
  outputs,
  plan,
  pullRequestCommits,
  pushCommits,
  summary,
} from './ci-changes-lib.mjs';
import { databaseOutputs, databasePlan } from './ci-database-lib.mjs';
import { SPEC_DIRS, buildGraph, readWebTree } from './e2e-affected-lib.mjs';

const event = process.env.GITHUB_EVENT_NAME ?? '';
if (!event) {
  console.error('GITHUB_EVENT_NAME is not set. GitHub sets it in a workflow; locally, set it to pull_request or push.');
  process.exit(2);
}

/** GitHub's event file, parsed, or null when it can't be read. */
function eventFile() {
  try {
    return JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? '', 'utf8'));
  } catch {
    return null;
  }
}

/** Whether `sha` is an ancestor of `after` in this checkout's history. */
function isAncestorOf(after) {
  return (sha) => {
    try {
      execFileSync('git', ['merge-base', '--is-ancestor', sha, after], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
}

/**
 * Where a push to main's range starts (ADR-0068): the commit main's previous CI run tested, from GitHub's API with the
 * job's read-only token (GITHUB_TOKEN), so the merges whose own runs were replaced while they waited are tested too.
 * When the API can't tell, the push's own `before`, with a warning: the nightly run then covers the rest.
 */
async function mainBase({ before, after }) {
  const { GITHUB_TOKEN: token, GITHUB_API_URL: api = 'https://api.github.com', GITHUB_REPOSITORY: repo } = process.env;
  try {
    if (!token || !repo) throw new Error('GITHUB_TOKEN or GITHUB_REPOSITORY is not set');
    const url = `${api}/repos/${repo}/actions/workflows/ci.yml/runs?branch=main&event=push&status=completed&per_page=30`;
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) throw new Error(`GitHub answered ${String(response.status)}`);
    const { workflow_runs: runs } = await response.json();
    const base = lastTested(runs, after, isAncestorOf(after));
    if (base) {
      console.log(`From the commit main's previous CI run tested, ${base.slice(0, 7)}, to ${after.slice(0, 7)}.`);
      return base;
    }
    console.log(
      `::notice title=changes::No earlier tested run on main: from the push's own before, ${before.slice(0, 7)}.`,
    );
  } catch (error) {
    console.log(
      `::warning title=changes::Can't read main's earlier CI runs (${String(error)}); from the push's own before.`,
    );
  }
  return before;
}

/**
 * The files the pull request changes since it left its base, or main changed since its previous tested run, or null,
 * with a warning, when git can't tell.
 */
async function changedFiles(mode, payload) {
  try {
    // Three dots: what the pull request changes since it left its base, whatever landed on the base since. Two for a
    // push: what main's commits change since the last tested one.
    let range;
    if (mode === MAIN) {
      const pushed = pushCommits(payload);
      range = `${await mainBase(pushed)}..${pushed.after}`;
    } else range = (({ base, head }) => `${base}...${head}`)(pullRequestCommits(payload));
    const diff = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', range], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return diff.split('\0').filter(Boolean);
  } catch (error) {
    const detail = error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : String(error);
    console.log(`::warning title=changes::Can't read the changed files (${detail}); both suites run whole.`);
    return null;
  }
}

/** The recorded durations, or none (each file then counts the same) when the file is missing. */
function durations() {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), 'tooling/e2e-durations.json'), 'utf8'));
  } catch {
    return {};
  }
}

// A push to main is the one push cut down to what it changes; a release's tag push, as any other event, runs everything.
const mode = event === 'push' && process.env.GITHUB_REF === 'refs/heads/main' ? MAIN : event;
const payload = eventFile();
const given = process.argv.indexOf('--files');
const files =
  mode !== PULL_REQUEST && mode !== MAIN
    ? null
    : given !== -1
      ? (process.argv[given + 1] ?? '').split(',').filter(Boolean)
      : await changedFiles(mode, payload);
const labels = (payload?.pull_request?.labels ?? []).map((label) => (typeof label === 'string' ? label : label?.name));
const optIn = mode === PULL_REQUEST && (labels.includes(E2E_LABEL) || process.argv.includes('--e2e'));
const graph = buildGraph(readWebTree(process.cwd()));
const specs = Object.fromEntries(
  Object.entries(graph.specs).map(([suite, paths]) => [
    suite,
    paths.map((path) => path.slice(SPEC_DIRS[suite].dir.length)),
  ]),
);
const context = { specs, durations: durations(), graph };
const decided = plan(mode, files, context, { optIn });
// Whether `database-checks` runs (#665): its own rules, written beside the browser tests' outputs.
const database = databasePlan(event, files);
const report = `${summary(decided, files, context, mode)}\n### Database checks in this run\n\n${database.reason}\n`;
console.log(report);
if (files) console.log(`Changed files:\n${files.map((file) => `  ${file}`).join('\n')}`);

const lines = `${outputs(decided, context.durations)}\n${databaseOutputs(database)}`;
const output = process.env.GITHUB_OUTPUT;
if (output) appendFileSync(output, `${lines}\n`);
else console.log(lines);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
