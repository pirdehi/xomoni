import { WEBSITE_WORKERS } from '../../../../tooling/ci-changes-lib.mjs';

/**
 * How the website's browser tests run side by side (#651). Every test makes its own account (`uniqueEmail`) and reads
 * its own emails by address (`mailpit.ts`), so tests run in parallel, a file's tests too (`fullyParallel`). The little
 * that one shard's tests can't each have their own is held with Playwright's test locks, declared on the tests that
 * touch it: `ALONE` for what every test reads, `FAKE_POLAR` (e2e/support/polar.ts) for the fake Polar's one port. A
 * file whose tests rely on one another's order says so with `test.describe.configure({ mode: 'default' })`.
 */

/** The environment variable that overrides how many workers run the website's tests at once (#651). */
export const WORKERS_ENV = 'XOMONI_E2E_WORKERS';

/** The most website workers a run may ask for: more would only wait on the one site and the one Supabase. */
export const MAX_WORKERS = 8;

/**
 * How many workers run the website's tests: `XOMONI_E2E_WORKERS` when set, a whole number from 1 to `MAX_WORKERS`;
 * otherwise `WEBSITE_WORKERS` (tooling/ci-changes-lib.mjs) on CI, the number the shards are balanced for, and one on a
 * developer's computer, shared with other work. Anything else fails the run, rather than guessing.
 */
export function websiteWorkers(value = process.env[WORKERS_ENV], ci = Boolean(process.env.CI)): number {
  const text = (value ?? '').trim();
  if (text === '') return ci ? WEBSITE_WORKERS : 1;
  const workers = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!(workers >= 1 && workers <= MAX_WORKERS))
    throw new Error(`${WORKERS_ENV} is "${text}"; use a whole number from 1 to ${String(MAX_WORKERS)}.`);
  return workers;
}

/** The tag of an `ALONE` test, which `tooling/e2e-shards-lib.mjs` reads in CI's log to weigh the shards. */
export const ALONE_TAG = '@alone';

/**
 * The details of a test, or a group, that changes or needs what every test of its shard reads (#651): whether sales are
 * open (`billing_live`: once open, Plus features are locked for every account on Free), or the fake Polar together with
 * open sales. Playwright's built-in `-exclusive-` lock runs such a test only while no other runs, so after the rest of
 * its shard, one at a time; its tag lets the shards' balance count it as the time it holds the whole runner. Use it only
 * for state no test can make its own, such as a new account or rows of its own.
 */
export const ALONE = { tag: ALONE_TAG, lock: '-exclusive-' } as const;
