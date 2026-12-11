// Records how long each spec file of the browser tests takes (#657), for tooling/e2e-shards-lib.mjs to balance CI's
// parts: reads a CI run's log on standard input and writes tooling/e2e-durations.json. Refresh it when the parts drift
// apart (a part's "Browser tests" step much longer than the others), from a run on main that ran every part:
//
//   gh run view <run id> --log | node tooling/e2e-durations.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { durationsFromLog } from './e2e-shards-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const durations = durationsFromLog(readFileSync(0, 'utf8'));
const counts = Object.entries(durations).map(([suite, files]) => `${suite} ${String(Object.keys(files).length)} files`);
if (Object.values(durations).every((files) => Object.keys(files).length === 0)) {
  console.error('No test durations in that log: give the log of a CI run whose e2e parts ran.');
  process.exit(1);
}
writeFileSync(join(ROOT, 'tooling/e2e-durations.json'), `${JSON.stringify(durations, null, 2)}\n`);
console.log(`Wrote tooling/e2e-durations.json: ${counts.join(', ')}.`);
