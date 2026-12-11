// Which spec files each browser-test shard of CI runs (#649): the files of a suite split over its shards by how long each
// took in a recent run, so the shards end together. Playwright's own `--shard` splits by the number of tests, in file
// order, and the website's tests differ by a factor of ten in length: on 2026-12-11 its eight shards took 6 to 21
// minutes (run 48691682343). The split is by whole files, as `--shard` was, so no file's tests are split between two
// runners. tooling/e2e-shards.mjs is the command line; tooling/e2e-shards.test.mjs tests this. No I/O here.

/** The two browser-test suites, as in tooling/ci-changes-lib.mjs, and where each one's spec files are under apps/web. */
export const SUITE_DIRS = Object.freeze({ website: 'e2e', extension: 'e2e/extension' });

/**
 * Folders under a suite's folder whose specs it doesn't run: exactly the website config's `testIgnore`
 * (apps/web/playwright.config.ts), the extension's suite and the release smoke test. Anything else Playwright would run
 * is planned here too, so no spec is left out of every shard.
 */
export const NOT_SPECS = Object.freeze({ website: ['extension/', 'release/'], extension: [] });

/** Playwright's default `testMatch`, which both configs keep: `*.spec.ts`, `*.test.mjs` and the rest. */
export const SPEC = /\.(?:spec|test)\.[cm]?[jt]sx?$/;

/** What a file with no recorded duration counts as, when the record has nothing to go by: a minute. */
export const DEFAULT_SECONDS = 60;

/**
 * The spec files of `suite` among `paths` (relative to the suite's folder, with `/`), sorted: what Playwright would run
 * with no filter.
 */
export function specFiles(suite, paths) {
  const ignored = NOT_SPECS[suite];
  if (!ignored) throw new Error(`no suite ${suite}; use ${Object.keys(SUITE_DIRS).join(' or ')}`);
  return paths.filter((path) => SPEC.test(path) && !ignored.some((dir) => path.startsWith(dir))).sort();
}

/** `i/N`, such as `3/10`, as `{ current, total }`; throws on anything else, or a shard past the total. */
export function parseShard(text) {
  const match = /^(\d+)\/(\d+)$/.exec(String(text));
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (!match || current < 1 || total < 1 || current > total)
    throw new Error(`"${text}" is no shard: use i/N, 1 ≤ i ≤ N`);
  return { current, total };
}

/** The median of `values` (a list of numbers), or null for none. */
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The seconds each of `files` counts for: its recorded duration, or, for a file the record doesn't have (a new spec), the
 * median of the recorded ones, so it lands on a shard like any other.
 */
export function estimates(files, recorded) {
  const known = files.filter((file) => Number.isFinite(recorded[file])).map((file) => recorded[file]);
  const fallback = median(known) ?? DEFAULT_SECONDS;
  return Object.fromEntries(files.map((file) => [file, Number.isFinite(recorded[file]) ? recorded[file] : fallback]));
}

/**
 * `files` split over `total` shards so their seconds are as even as can be: the longest first, each to the shard with
 * the least so far (ties to the lower shard; equal files by name). The same files and record give the same split on
 * every runner. Returns `total` lists of `{ files, seconds }`, each list's files sorted; every file is in exactly one.
 */
export function assign(files, recorded, total) {
  const seconds = estimates(files, recorded);
  const shards = Array.from({ length: total }, () => ({ files: [], seconds: 0 }));
  const order = [...files].sort((a, b) => seconds[b] - seconds[a] || a.localeCompare(b));
  for (const file of order) {
    const lightest = shards.reduce((best, shard) => (shard.seconds < best.seconds ? shard : best), shards[0]);
    lightest.files.push(file);
    lightest.seconds += seconds[file];
  }
  for (const shard of shards) shard.files.sort();
  return shards;
}

/** The units the list reporter writes a duration in: `512ms`, `6.3s`, `1.2m`. */
const UNIT = { ms: 0.001, s: 1, m: 60 };

/**
 * One finished test of Playwright's `list` reporter, in a run's log: the project in brackets, the file and its place,
 * the title, and the duration in parentheses at the end. GitHub's prefix (job, step, timestamp) may come before it.
 */
const LIST_LINE = /\[([\w-]+)\] › (\S+?):\d+:\d+ › .*\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;

/**
 * The seconds each spec file of `suite` took in `log` (a CI run's log, or Playwright's `list` output), summed over its
 * tests in `project` (`chromium` by default): retries are left out, as a flake's extra time is no part of the file's
 * usual length. Paths are relative to the suite's folder (`auth.spec.ts`, not `e2e/auth.spec.ts`); a file of the other
 * suite is left out.
 */
export function durationsFromLog(log, suite, project = 'chromium') {
  const dir = `${SUITE_DIRS[suite]}/`;
  const totals = {};
  for (const line of log.split('\n')) {
    if (/\(retry #\d+\)/.test(line)) continue;
    const match = LIST_LINE.exec(line);
    if (!match || match[1] !== project) continue;
    // The reporter writes paths from apps/web (`e2e/auth.spec.ts`) or from the config's folder (`extension/plan.spec.ts`).
    const path = match[2].startsWith('e2e/') ? match[2] : `e2e/${match[2]}`;
    if (!path.startsWith(dir)) continue;
    const file = path.slice(dir.length);
    if (specFiles(suite, [file]).length === 0) continue;
    totals[file] = (totals[file] ?? 0) + Number(match[3]) * UNIT[match[4]];
  }
  return Object.fromEntries(Object.entries(totals).map(([file, seconds]) => [file, Math.round(seconds)]));
}

/**
 * The record after a run: the run's durations for the files it ran, the record's for the spec files it didn't, and
 * nothing for files that no longer exist. Keys sorted, so the file diffs well.
 */
export function updateRecord(previous, measured, files) {
  const next = {};
  for (const file of [...files].sort()) {
    if (Number.isFinite(measured[file])) next[file] = measured[file];
    else if (Number.isFinite(previous[file])) next[file] = previous[file];
  }
  return next;
}
