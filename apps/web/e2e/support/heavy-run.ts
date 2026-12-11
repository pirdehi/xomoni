import { holdUntilExit } from '../../../../tooling/heavy-lock.mjs';

/**
 * Whether this process is Playwright's runner about to run tests: `playwright test`, without `--list` (an editor
 * listing the tests), `--ui` (which waits for a person) or `--help`, and not one of its workers, which load the config
 * too.
 */
export function runsTests(argv: readonly string[], env: Readonly<Record<string, string | undefined>>): boolean {
  if (env.TEST_WORKER_INDEX !== undefined || env.TEST_PARALLEL_INDEX !== undefined) return false;
  if (argv[2] !== 'test') return false;
  return !argv.some(
    (arg) => arg === '--list' || arg === '--ui' || arg.startsWith('--ui-') || arg === '--help' || arg === '-h',
  );
}

/**
 * Makes a browser-test run a heavy run on a developer's computer (#649): it waits for the machine-wide lock of
 * tooling/heavy-lock.mjs, saying who holds it, and holds it until the run ends, so it never runs beside a full verify,
 * another browser-test run or `next build`. The web server's build and the workers inherit the lock. In CI it does
 * nothing.
 */
export function holdHeavyLock(label: string, argv = process.argv, env = process.env): void {
  if (runsTests(argv, env)) holdUntilExit(label);
}
