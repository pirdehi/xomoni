// Which spec files each part of a browser-test suite runs in CI (#657): the parts are balanced by how long each file
// took, not by how many tests it has. Playwright's own `--shard` cuts the list of tests into equal counts in file
// order, so the slow brand-* files, next to each other in the alphabet, all landed in one shard: on #647 the website's
// shards took from 10 to 21 minutes for about 13 minutes of work each. Here the slowest file goes first, each to the
// part with the least time so far (longest processing time first), so every part ends close to the average.
//
// The durations come from a CI run (`tooling/e2e-durations.mjs`) and live in tooling/e2e-durations.json. A file with
// no duration yet, a new one, counts as the median, so it is still run, once. The list of files is read from the disk,
// never from the durations, so no spec file can be left out. CI's `changes` job balances its parts with `balance`
// (tooling/ci-changes-lib.mjs), over every file or, on a pull request, the files it can affect (#664).
//
// The website's parts run several workers (#651), and a test tagged `@alone` (apps/web/e2e/support/parallel.ts) runs
// with no other beside it, so it holds the whole runner: `<suite>-alone` records those tests' seconds per file, and a
// file counts as its time plus (workers - 1) times its alone time. A part's time divided by the workers is then about
// how long it runs.
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Each suite's test folder, relative to apps/web, and the folders under it that belong to another suite or config: the
 * website's `playwright.config.ts` ignores the extension's and the release's folders the same way.
 */
export const SUITE_DIRS = {
  website: { dir: 'e2e', skip: ['extension', 'release'] },
  extension: { dir: 'e2e/extension', skip: [] },
};

/** The seconds a file with no recorded duration counts as when there are no durations at all. */
export const DEFAULT_SECONDS = 60;

/** The tag of a test that runs with no other test beside it (`ALONE` in apps/web/e2e/support/parallel.ts, #651). */
export const ALONE_TAG = '@alone';

/** The key of tooling/e2e-durations.json that holds a suite's `@alone` seconds per file. */
export const aloneKey = (suite) => `${suite}-alone`;

/**
 * How many workers a suite's parts run: `XOMONI_E2E_WORKERS` when set (#651), as apps/web/e2e/support/parallel.ts
 * reads it, else `fallback`. Only the website's `@alone` tests depend on it: the extension's have none.
 */
export function workersFrom(value, fallback = 1) {
  const text = String(value ?? '').trim();
  if (text === '') return fallback;
  const workers = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!(workers >= 1)) throw new Error(`XOMONI_E2E_WORKERS is "${text}"; use a whole number from 1.`);
  return workers;
}

/**
 * The spec files of `suite` under `webRoot` (apps/web), relative to the suite's test folder with `/` separators,
 * sorted, so every part computes the same list.
 */
export function specFiles(suite, webRoot) {
  const { dir, skip } = SUITE_DIRS[suite];
  const base = join(webRoot, dir);
  const found = [];
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (folder === base && skip.includes(entry.name)) continue;
        walk(path);
      } else if (entry.name.endsWith('.spec.ts')) {
        found.push(relative(base, path).split(sep).join('/'));
      }
    }
  };
  walk(base);
  return found.sort();
}

/** The middle of the recorded durations, or `DEFAULT_SECONDS` when there are none. */
export function median(durations) {
  const values = Object.values(durations)
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);
  if (values.length === 0) return DEFAULT_SECONDS;
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

/**
 * `files` split into `count` parts of about equal time: the slowest file first, each to the part with the least
 * time so far (the lowest-numbered on a tie), so the result depends only on the files and their durations. Each part
 * lists its files sorted, with its total. With `workers` above one, a file's `alone` seconds count `workers` times,
 * since nothing else runs beside them (#651).
 */
export function balance(files, durations, count, { alone = {}, workers = 1 } = {}) {
  if (!Number.isInteger(count) || count < 1) throw new Error(`A suite needs at least one part, not ${String(count)}.`);
  const fallback = median(durations);
  const seconds = (file) => {
    const value = durations[file];
    const extra = Number.isFinite(alone[file]) && alone[file] > 0 ? alone[file] * (workers - 1) : 0;
    return (Number.isFinite(value) && value > 0 ? value : fallback) + extra;
  };
  const parts = Array.from({ length: count }, () => ({ files: [], seconds: 0 }));
  const order = [...new Set(files)].sort((a, b) => seconds(b) - seconds(a) || a.localeCompare(b));
  for (const file of order) {
    let least = parts[0];
    for (const part of parts) if (part.seconds < least.seconds) least = part;
    least.files.push(file);
    least.seconds += seconds(file);
  }
  for (const part of parts) part.files.sort();
  return parts;
}

/** `i/n`, as the CI matrix names a part, read as numbers; anything else is refused. */
export function parseShard(shard) {
  const match = /^(\d+)\/(\d+)$/.exec(String(shard));
  const index = match ? Number(match[1]) : NaN;
  const count = match ? Number(match[2]) : NaN;
  if (!match || count < 1 || index < 1 || index > count)
    throw new Error(`Not a part: "${String(shard)}" (expected i/n).`);
  return { index, count };
}

/**
 * The files part `shard` (`i/n`) of `suite` runs. A part with no file is refused: an empty list would mean "every
 * file" to Playwright's config, and the part would run the whole suite.
 */
export function filesForShard(suite, shard, webRoot, durations, workers = 1) {
  if (!(suite in SUITE_DIRS)) throw new Error(`Unknown suite "${String(suite)}".`);
  const { index, count } = parseShard(shard);
  const files = specFiles(suite, webRoot);
  const part = balance(files, durations?.[suite] ?? {}, count, {
    alone: durations?.[aloneKey(suite)] ?? {},
    workers,
  })[index - 1];
  if (part.files.length === 0) throw new Error(`Part ${shard} of the ${suite} suite has no file: use fewer parts.`);
  return part.files;
}

/**
 * Per-file durations, in seconds, from a CI run's log (`gh run view <id> --log`): every passed or failed test line of
 * the e2e parts, `✓ 12 [chromium] › e2e/auth.spec.ts:10:3 › … (4.2s)`, summed per file and suite, and the seconds of
 * the tests tagged `@alone` again under `<suite>-alone` (#651). A retried test counts each attempt, since each takes its
 * time. Edge's parts are left out: they run the same files.
 */
export function durationsFromLog(log) {
  const result = { website: {}, extension: {}, [aloneKey('website')]: {}, [aloneKey('extension')]: {} };
  const line =
    /^e2e \((website|extension)-\d+\)\t.*[✓✘]\s+\d+\s+\[[^\]]+\] › e2e\/(\S+?\.spec\.ts):\d+:\d+ .*\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;
  for (const text of log.split('\n')) {
    const match = line.exec(text);
    if (!match) continue;
    const [, suite, path, amount, unit] = match;
    const file = suite === 'extension' ? path.replace(/^extension\//, '') : path;
    const seconds = Number(amount) * (unit === 'ms' ? 0.001 : unit === 'm' ? 60 : 1);
    result[suite][file] = (result[suite][file] ?? 0) + seconds;
    if (text.split(/\s+/).includes(ALONE_TAG)) {
      const alone = result[aloneKey(suite)];
      alone[file] = (alone[file] ?? 0) + seconds;
    }
  }
  for (const suite of Object.keys(result))
    result[suite] = Object.fromEntries(
      Object.entries(result[suite])
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([file, seconds]) => [file, Math.round(seconds * 10) / 10]),
    );
  return result;
}
