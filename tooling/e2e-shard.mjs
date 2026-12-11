// Prints the spec files one part of a browser-test suite runs when CI runs every file (#657): see
// tooling/e2e-shards-lib.mjs. CI's `changes` job puts the same files in each part of its matrix (tooling/ci-changes.mjs,
// with the same `balance`; a test holds them equal), which the e2e parts pass to Playwright as E2E_FILES; a pull
// request's parts hold only the files it can affect (#664). This is for a look at the parts, or a part run locally:
//
//   E2E_FILES="$(node tooling/e2e-shard.mjs website 2/8)" npx playwright test   (in apps/web)
//
//   node tooling/e2e-shard.mjs website 2/8     the website's second part of eight
//   node tooling/e2e-shard.mjs extension 1/3   the extension's first part of three
//   node tooling/e2e-shard.mjs website 8       every part of eight, with its estimated time (to compare plans)
//
// Each suite's parts run its `WORKERS` (tooling/ci-changes-lib.mjs; the website's `XOMONI_E2E_WORKERS` overrides
// them, #651): the tests that run alone (`@alone`) are weighed by the workers they keep idle, and the estimate is a part's time
// on that many workers.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORKERS } from './ci-changes-lib.mjs';
import { aloneKey, balance, filesForShard, specFiles, workersFrom } from './e2e-shards-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'apps/web');
const durations = JSON.parse(readFileSync(join(ROOT, 'tooling/e2e-durations.json'), 'utf8'));
const [suite, shard] = process.argv.slice(2);
const workers = suite === 'website' ? workersFrom(process.env.XOMONI_E2E_WORKERS, WORKERS.website) : WORKERS[suite];

if (/^\d+$/.test(shard ?? '')) {
  const parts = balance(specFiles(suite, WEB), durations[suite] ?? {}, Number(shard), {
    alone: durations[aloneKey(suite)] ?? {},
    workers,
  });
  parts.forEach((part, i) =>
    console.log(
      `${suite} ${String(i + 1)}/${shard}: ${String(Math.round(part.seconds / workers))} s on ${String(workers)} worker(s), ${String(part.files.length)} files`,
    ),
  );
} else {
  console.log(filesForShard(suite, shard, WEB, durations, workers).join(','));
}
