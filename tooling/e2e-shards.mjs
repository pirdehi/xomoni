// The spec files of one browser-test shard in CI, and the record of how long each file takes (#649). The rules are in
// tooling/e2e-shards-lib.mjs; the record is tooling/e2e-durations.json.
//
//   node tooling/e2e-shards.mjs files website 3/10     the website's third shard of ten, as CI's step runs it
//   node tooling/e2e-shards.mjs plan extension 4       every shard, with its files and expected minutes
//   node tooling/e2e-shards.mjs record 48691682343     the record from a CI run's Chromium shards (needs gh)
//   node tooling/e2e-shards.mjs record --log run.log   the same from a log saved before
//
// `files` prints the files on one line, separated by spaces, for XOMONI_E2E_FILES; it fails, printing nothing on
// stdout, rather than give a shard nothing to run.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUITE_DIRS, assign, durationsFromLog, parseShard, specFiles, updateRecord } from './e2e-shards-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'apps/web');
/** The record of each spec file's seconds, per suite. `XOMONI_E2E_DURATIONS` points elsewhere, for the tests. */
const RECORD = process.env.XOMONI_E2E_DURATIONS || join(ROOT, 'tooling/e2e-durations.json');

/** Every file under `dir`, relative to it, with `/`. */
function walk(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(path, base);
    return [relative(base, path).split(sep).join('/')];
  });
}

/** The suite's spec files, relative to its folder. */
function suiteFiles(suite) {
  return specFiles(suite, walk(join(WEB, SUITE_DIRS[suite])));
}

/** The record, as `{ source, website, extension }`. */
function readRecord() {
  return JSON.parse(readFileSync(RECORD, 'utf8'));
}

/** The suite named on the command line, or a usage error. */
function suiteArg(value) {
  if (!Object.hasOwn(SUITE_DIRS, value ?? '')) fail(`name a suite: ${Object.keys(SUITE_DIRS).join(' or ')}`);
  return value;
}

/** Prints `message` and how to use the command, and exits with 2. */
function fail(message) {
  console.error(`e2e-shards: ${message}`);
  console.error(
    'Usage: node tooling/e2e-shards.mjs files <suite> <i/N> | plan <suite> <N> | record <run-id | --log file>',
  );
  process.exit(2);
}

/** Minutes, to one decimal. */
const minutes = (seconds) => `${(seconds / 60).toFixed(1)} min`;

/** The logs of the Chromium browser-test jobs of a CI run, joined, read with gh. */
function runLog(runId) {
  const repo = execFileSync('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim();
  const jobs = execFileSync(
    'gh',
    ['api', '--paginate', `repos/${repo}/actions/runs/${runId}/jobs`, '--jq', '.jobs[] | "\\(.id) \\(.name)"'],
    { cwd: ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .map((line) => /^(\d+) (e2e \((?:website|extension)-\d+\))$/.exec(line))
    .filter(Boolean);
  if (!jobs.length) fail(`run ${runId} has no e2e (website-n) or e2e (extension-n) job`);
  return jobs
    .map(([, id, name]) => {
      console.error(`Reading ${name}…`);
      return execFileSync('gh', ['run', 'view', '-R', repo, '--job', id, '--log'], {
        cwd: ROOT,
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
      });
    })
    .join('\n');
}

const [command, ...args] = process.argv.slice(2);
if (command === 'files' || command === 'plan') {
  const suite = suiteArg(args[0]);
  const files = suiteFiles(suite);
  const recorded = readRecord()[suite] ?? {};
  if (command === 'files') {
    let shard;
    try {
      shard = parseShard(args[1]);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
    const mine = assign(files, recorded, shard.total)[shard.current - 1];
    if (!mine.files.length) fail(`shard ${args[1]} of the ${suite}'s ${files.length} spec files would run nothing`);
    const unknown = mine.files.filter((file) => !Number.isFinite(recorded[file]));
    console.error(
      `The ${suite}'s shard ${args[1]}: ${mine.files.length} of ${files.length} spec files, about ${minutes(mine.seconds)} of tests` +
        (unknown.length ? ` (${unknown.join(', ')} not in the record yet: counted at the median)` : '') +
        '.',
    );
    console.log(mine.files.join(' '));
  } else {
    const total = Number(args[1]);
    if (!Number.isInteger(total) || total < 1) fail('give the number of shards');
    assign(files, recorded, total).forEach((shard, i) =>
      console.log(`${suite} ${i + 1}/${total}: ${minutes(shard.seconds)}, ${shard.files.join(' ')}`),
    );
  }
} else if (command === 'record') {
  const log =
    args[0] === '--log'
      ? readFileSync(args[1] ?? fail('give the log file'), 'utf8')
      : runLog(args[0] ?? fail('give a run id'));
  const previous = readRecord();
  const next = { source: args[0] === '--log' ? `the log ${args[1]}` : `CI run ${args[0]}` };
  for (const suite of Object.keys(SUITE_DIRS)) {
    const measured = durationsFromLog(log, suite);
    next[suite] = updateRecord(previous[suite] ?? {}, measured, suiteFiles(suite));
    console.error(
      `${suite}: ${Object.keys(measured).length} files measured, ${Object.keys(next[suite]).length} recorded.`,
    );
  }
  writeFileSync(RECORD, `${JSON.stringify(next, null, 2)}\n`);
  console.error(`Wrote ${relative(ROOT, RECORD)}.`);
} else {
  fail(command ? `no command ${command}` : 'name a command');
}
