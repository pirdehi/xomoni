// The local quality gate.
//
// `npm run verify` (no flag) is the full suite, all CI's `verify` job runs before anything can merge: the checks, the
// extension's build and packaging, the unit tests, the website's production build and its browser-bundle check.
// `npm run verify:changed` (`--changed`) is the fast mode the pre-push hook runs: only what a push can break, scoped to
// the files changed since the merge base with origin/main (tooling/verify-changed-lib.mjs). `XOMONI_FULL_VERIFY=1 git
// push` makes the hook run the full suite, and `XOMONI_VERIFY_BASE=<ref>` compares with another branch than origin/main,
// such as the one a stacked branch starts from. See CONTRIBUTING.md and docs/TESTING.md.
//
// On a developer's computer (not in CI), the full suite is a heavy run: it waits for the machine-wide lock of
// tooling/heavy-lock.mjs, so it never runs beside another full verify, browser-test run or `next build` (#649). Both
// modes give Vitest half the computer's cores (VITEST_MAX_WORKERS), unless it is set already.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdUntilExit, skipReason } from './heavy-lock.mjs';
import { BASE_REF, EXTENSION_PACKAGING, WEBSITE_BUILD, gitChanges, planChanged } from './verify-changed-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** `{ label, command }` for an npm script, run as `npm run --silent <script>`. */
const script = ([label, name]) => ({ label, command: ['npm', 'run', '--silent', name] });

/**
 * The full suite, in order: the checks, the extension's build and packaging, the unit tests, then the website's
 * production build and its bundle check, last as the slowest. All CI's `verify` job runs.
 */
const FULL = [
  ...[
    ['Formatting', 'format:check'],
    ['Lint and code documentation', 'lint'],
    ['Types', 'typecheck'],
    ['Architecture rules', 'arch'],
    ['Documentation', 'docs:check'],
    ['README from the feature registry', 'readme:check'],
    ['Test presence', 'tests:check'],
    ['User scenarios', 'scenarios:check'],
    ['Tooling tests', 'test:tooling'],
    ['No remote code (extension build)', 'remote-code:check'],
  ].map(script),
  ...EXTENSION_PACKAGING,
  script(['Unit tests and coverage', 'test']),
  ...WEBSITE_BUILD,
];

/** The workspaces under apps/ and packages/, each with its folder, name, `@xomoni/…` dependencies and script names. */
function readWorkspaces() {
  return ['apps', 'packages'].flatMap((group) =>
    readdirSync(join(ROOT, group))
      .filter((name) => existsSync(join(ROOT, group, name, 'package.json')))
      .map((name) => {
        const pkg = JSON.parse(readFileSync(join(ROOT, group, name, 'package.json'), 'utf8'));
        const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((dep) =>
          dep.startsWith('@xomoni/'),
        );
        return { dir: `${group}/${name}`, name: pkg.name, deps, scripts: Object.keys(pkg.scripts ?? {}) };
      }),
  );
}

/** Runs git in the repository and returns its exit status and output. */
function git(args) {
  const { status, stdout } = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status, stdout };
}

/** The steps to run: the full suite, or the fast plan for the changed files when `--changed` is given. */
function chooseSteps() {
  if (!process.argv.includes('--changed')) return FULL;
  const ref = process.env.XOMONI_VERIFY_BASE || BASE_REF;
  const changes = gitChanges(git, ref);
  const plan = planChanged(changes, readWorkspaces());
  if (plan.full !== null) {
    console.log(`verify --changed: ${plan.full}, so the full suite runs.`);
    return FULL;
  }
  const count = changes.present.length + changes.deleted.length;
  console.log(
    `verify --changed: ${count} file${count === 1 ? '' : 's'} changed since ${changes.base.slice(0, 9)}, the merge base with ${ref}.`,
  );
  return plan.steps;
}

const steps = chooseSteps();
if (steps === FULL) holdUntilExit('npm run verify (the full suite)');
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
