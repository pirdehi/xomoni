// Prints the spec files one part of a browser-test suite runs in CI, comma-separated (#657): see
// tooling/e2e-shards-lib.mjs. CI's e2e parts pass them to Playwright as E2E_FILES.
//
//   node tooling/e2e-shard.mjs website 2/8     the website's second part of eight
//   node tooling/e2e-shard.mjs extension 1/3   the extension's first part of three
//   node tooling/e2e-shard.mjs website 8       every part of eight, with its estimated time (to compare plans)
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { balance, filesForShard, specFiles } from './e2e-shards-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'apps/web');
const durations = JSON.parse(readFileSync(join(ROOT, 'tooling/e2e-durations.json'), 'utf8'));
const [suite, shard] = process.argv.slice(2);

if (/^\d+$/.test(shard ?? '')) {
  const parts = balance(specFiles(suite, WEB), durations[suite] ?? {}, Number(shard));
  parts.forEach((part, i) =>
    console.log(
      `${suite} ${String(i + 1)}/${shard}: ${String(Math.round(part.seconds))} s, ${String(part.files.length)} files`,
    ),
  );
} else {
  console.log(filesForShard(suite, shard, WEB, durations).join(','));
}
