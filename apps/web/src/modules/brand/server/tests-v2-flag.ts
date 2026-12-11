import 'server-only';
// The switch for the five tests of Phase 23 (#617): `BRAND_TESTS_V2` in the server's environment, read only here. It
// sits behind the brand book's own switch (`BRAND_BOOK`, flag.ts): nothing of it shows while the brand book is off for
// the person. The four first tests keep working whatever it says, until #621 moves the brand book to the five.
//
// - `on`: the five tests at /brand/tests/v2, linked from /brand/tests, each answer saved in the database.
// - `sample`: only the synthetic sample at /brand/tests/v2/sample, which saves nothing, for the founder's review.
// - `off`, or anything else: neither. Unset on a Vercel preview deployment (`VERCEL_ENV=preview`), it is `sample`, so
//   a branch's preview shows the pages without a database that has the new tests; production stays `off` until set.
//
// `on` includes the sample too.

/** The environment variable that switches the five tests on (`on`) or shows their sample (`sample`). Set in Vercel. */
export const TESTS_V2_VARIABLE = 'BRAND_TESTS_V2';

/** The switch's three states. */
export type TestsV2Mode = 'on' | 'sample' | 'off';

type Env = Readonly<Record<string, string | undefined>>;

/** The switch's state from the environment: exactly `on` or `sample`; unset on a preview deployment, `sample`. */
export function testsV2Mode(env: Env = process.env): TestsV2Mode {
  const value = env[TESTS_V2_VARIABLE];
  if (value === 'on' || value === 'sample') return value;
  if (value === undefined && env.VERCEL_ENV === 'preview') return 'sample';
  return 'off';
}

/** Whether the five tests are on: their pages and the answers' route. */
export function testsV2On(env: Env = process.env): boolean {
  return testsV2Mode(env) === 'on';
}

/** Whether the synthetic sample of the pages shows. */
export function testsV2SampleOn(env: Env = process.env): boolean {
  return testsV2Mode(env) !== 'off';
}
