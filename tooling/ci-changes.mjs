// The `changes` job of .github/workflows/ci.yml (#563, #664, ADR-0055): decides which browser-test spec files the run
// needs, in how many parts, and writes the matrices of `e2e-parts` and `e2e-edge-parts` to $GITHUB_OUTPUT, each part
// with its files. For a pull request it reads the base and head from the event file GitHub writes
// ($GITHUB_EVENT_PATH), never from an expression, the changed files from git, and the graph of apps/web from the
// checkout in the current folder; any other event runs everything. The rules are in tooling/ci-changes-lib.mjs and
// tooling/e2e-affected-lib.mjs. It also writes whether `database-checks` runs (#665, tooling/ci-database-lib.mjs).
// Node's built-ins only, so the job needs no `npm ci`.
//
//   GITHUB_EVENT_NAME=pull_request GITHUB_EVENT_PATH=event.json node tooling/ci-changes.mjs
//   GITHUB_EVENT_NAME=pull_request node tooling/ci-changes.mjs --files a.tsx,b.ts   (a plan for these files, locally)
//
// Prints the plan. When it can't read the changed files it says why and runs both suites; it fails when it can't
// write its outputs, or when a suite it must run has no spec file.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PULL_REQUEST, outputs, plan, pullRequestCommits, summary } from './ci-changes-lib.mjs';
import { databaseOutputs, databasePlan } from './ci-database-lib.mjs';
import { SPEC_DIRS, buildGraph, readWebTree } from './e2e-affected-lib.mjs';

const event = process.env.GITHUB_EVENT_NAME ?? '';
if (!event) {
  console.error('GITHUB_EVENT_NAME is not set. GitHub sets it in a workflow; locally, set it to pull_request or push.');
  process.exit(2);
}

/** The files the pull request changes since it left its base, or null, with a warning, when git can't tell. */
function changedFiles() {
  try {
    const { base, head } = pullRequestCommits(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? '', 'utf8')));
    // Three dots: what the pull request changes since it left its base, whatever landed on the base since.
    const diff = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `${base}...${head}`], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return diff.split('\0').filter(Boolean);
  } catch (error) {
    const detail = error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : String(error);
    console.log(`::warning title=changes::Can't read the changed files (${detail}); running both suites.`);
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

const given = process.argv.indexOf('--files');
const files =
  event !== PULL_REQUEST
    ? null
    : given !== -1
      ? (process.argv[given + 1] ?? '').split(',').filter(Boolean)
      : changedFiles();
const graph = buildGraph(readWebTree(process.cwd()));
const specs = Object.fromEntries(
  Object.entries(graph.specs).map(([suite, paths]) => [
    suite,
    paths.map((path) => path.slice(SPEC_DIRS[suite].dir.length)),
  ]),
);
const context = { specs, durations: durations(), graph };
const decided = plan(event, files, context);
// Whether `database-checks` runs (#665): its own rules, written beside the browser tests' outputs.
const database = databasePlan(event, files);
const report = `${summary(decided, files, context)}\n### Database checks in this run\n\n${database.reason}\n`;
console.log(report);
if (files) console.log(`Changed files:\n${files.map((file) => `  ${file}`).join('\n')}`);

const lines = `${outputs(decided, context.durations)}\n${databaseOutputs(database)}`;
const output = process.env.GITHUB_OUTPUT;
if (output) appendFileSync(output, `${lines}\n`);
else console.log(lines);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
