// The local quality gate.
//
// `npm run verify` (no flag) is the full suite, all CI's `verify` runs before anything can merge: the checks, the
// extension's build and packaging, the unit tests, the website's production build and its browser-bundle check.
// `npm run verify -- --group <name>` runs one group of the full suite (tooling/verify-suite-lib.mjs): CI's `verify` runs
// every group in a job of its own, side by side, behind one gate (#662), and the groups together are the full suite.
// `npm run verify:changed` (`--changed`) is the fast mode the pre-push hook runs: only what a push can break, scoped to
// the files changed since the merge base with origin/main (tooling/verify-changed-lib.mjs). `XOMONI_FULL_VERIFY=1 git
// push` makes the hook run the full suite, and `XOMONI_VERIFY_BASE=<ref>` compares with another branch than origin/main,
// such as the one a stacked branch starts from. See CONTRIBUTING.md and docs/TESTING.md.
//
// On a developer's computer (not in CI), the full suite and a group are heavy runs: they wait for the machine-wide lock
// of tooling/heavy-lock.mjs, so they never run beside another full verify, browser-test run or `next build` (#649).
// Every mode gives Vitest half the computer's cores (VITEST_MAX_WORKERS), unless it is set already.
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdUntilExit, skipReason } from './heavy-lock.mjs';
import { BASE_REF, gitChanges, planChanged } from './verify-changed-lib.mjs';
import { fullSuite, parseArgs, readWorkspaces, stepsOf } from './verify-suite-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Runs git in the repository and returns its exit status and output. */
function git(args) {
  const { status, stdout } = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status, stdout };
}

/**
 * The steps to run and whether they are a heavy run: the full suite, one group of it with `--group`, or the fast plan
 * for the changed files with `--changed`.
 */
function chooseSteps({ changed, group }) {
  const workspaces = readWorkspaces(ROOT);
  const full = fullSuite(workspaces);
  if (group !== null) {
    const steps = stepsOf(full, group);
    console.log(`verify --group ${group}: ${steps.length} of the full suite's ${full.length} steps.`);
    return { steps, heavy: `npm run verify -- --group ${group}` };
  }
  if (!changed) return { steps: full, heavy: 'npm run verify (the full suite)' };
  const ref = process.env.XOMONI_VERIFY_BASE || BASE_REF;
  const changes = gitChanges(git, ref);
  const plan = planChanged(changes, workspaces);
  if (plan.full !== null) {
    console.log(`verify --changed: ${plan.full}, so the full suite runs.`);
    return { steps: full, heavy: 'npm run verify (the full suite)' };
  }
  const count = changes.present.length + changes.deleted.length;
  console.log(
    `verify --changed: ${count} file${count === 1 ? '' : 's'} changed since ${changes.base.slice(0, 9)}, the merge base with ${ref}.`,
  );
  return { steps: plan.steps, heavy: null };
}

let args;
try {
  args = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(2);
}
const { steps, heavy } = chooseSteps(args);
if (heavy) holdUntilExit(heavy);
if (!skipReason() && !process.env.VITEST_MAX_WORKERS)
  process.env.VITEST_MAX_WORKERS = String(Math.max(1, Math.floor(availableParallelism() / 2)));

const results = [];
const began = Date.now();
for (const { label, command, env, skipped } of steps) {
  if (skipped) {
    results.push({ label, skipped });
    continue;
  }
  const [program, ...args] = command;
  const shown = command.length > 8 ? `${command.slice(0, 8).join(' ')} …` : command.join(' ');
  console.log(`\n━━ ${label} (${shown}${env ? ", with CI's public placeholders for the environment" : ''})`);
  const started = Date.now();
  const { status } = spawnSync(program, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: env ? { ...process.env, ...env } : process.env,
  });
  results.push({ label, ok: status === 0, seconds: ((Date.now() - started) / 1000).toFixed(1) });
  if (status !== 0) break;
}

console.log('\n━━ Summary');
for (const { label, ok, seconds, skipped } of results)
  console.log(skipped ? `  – ${label} (skipped: ${skipped})` : `  ${ok ? '✓' : '✗'} ${label} (${seconds}s)`);
console.log(`  Total: ${((Date.now() - began) / 1000).toFixed(1)}s`);
const failed = results.find((r) => r.ok === false);
if (failed) {
  console.error(`\nverify failed at "${failed.label}". Fix it before pushing; see CONTRIBUTING.md.`);
  process.exit(1);
}
console.log('\nAll checks passed.');
