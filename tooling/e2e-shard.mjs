// Prints the spec files one part of a browser-test suite runs in CI, comma-separated (#657): see
// tooling/e2e-shards-lib.mjs. CI's e2e parts pass them to Playwright as E2E_FILES.
//
//   node tooling/e2e-shard.mjs website 2/8     the website's second part of eight
//   node tooling/e2e-shard.mjs extension 1/3   the extension's first part of three
//   node tooling/e2e-shard.mjs website 8       every part of eight, with its estimated time (to compare plans)
//
// The website's parts run `WEBSITE_WORKERS` workers (tooling/ci-changes-lib.mjs, #651; `XOMONI_E2E_WORKERS` overrides
// it): the tests that run alone (`@alone`) are weighed by the workers they keep idle, and the estimate is a part's time
// on that many workers.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEBSITE_WORKERS } from './ci-changes-lib.mjs';
import { aloneKey, balance, filesForShard, specFiles, workersFrom } from './e2e-shards-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'apps/web');
const durations = JSON.parse(readFileSync(join(ROOT, 'tooling/e2e-durations.json'), 'utf8'));
const [suite, shard] = process.argv.slice(2);
const workers = suite === 'website' ? workersFrom(process.env.XOMONI_E2E_WORKERS, WEBSITE_WORKERS) : 1;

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
