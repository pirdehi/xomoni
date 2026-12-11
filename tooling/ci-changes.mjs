// The `changes` job of .github/workflows/ci.yml (#563, ADR-0055): decides which browser tests the run needs, and
// writes the matrices of `e2e-parts` and `e2e-edge-parts` to $GITHUB_OUTPUT, with whether `database-checks` runs
// (#665, tooling/ci-database-lib.mjs). For a pull request it reads the base and
// head from the event file GitHub writes ($GITHUB_EVENT_PATH), never from an expression, and the changed files from
// git; any other event runs everything. The rules are in tooling/ci-changes-lib.mjs. Node's built-ins only, so the job
// needs no `npm ci`.
//
//   GITHUB_EVENT_NAME=pull_request GITHUB_EVENT_PATH=event.json node tooling/ci-changes.mjs
//
// Prints the plan. When it can't read the changed files it says why and runs both suites: it fails only when it can't
// write its outputs.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { PULL_REQUEST, outputs, plan, pullRequestCommits, summary } from './ci-changes-lib.mjs';
import { databaseOutputs, databasePlan } from './ci-database-lib.mjs';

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

const files = event === PULL_REQUEST ? changedFiles() : null;
const decided = plan(event, files);
// Whether `database-checks` runs (#665): its own rules, written beside the browser tests' outputs.
const database = databasePlan(event, files);
const report = `${summary(decided, files)}\n### Database checks in this run\n\n${database.reason}\n`;
console.log(report);
if (files) console.log(`Changed files:\n${files.map((file) => `  ${file}`).join('\n')}`);

const output = process.env.GITHUB_OUTPUT;
if (output) appendFileSync(output, `${outputs(decided)}\n${databaseOutputs(database)}\n`);
else console.log(`${outputs(decided)}\n${databaseOutputs(database)}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
