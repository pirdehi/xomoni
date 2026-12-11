// Tests for tooling/e2e-shards-lib.mjs (#657), run by `node --test 'tooling/*.test.mjs'` in `npm run verify`: CI's
// browser-test parts run every spec file exactly once, balanced by duration, and the repository's own plan holds.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SHARDS } from './ci-changes-lib.mjs';
import {
  DEFAULT_SECONDS,
  aloneKey,
  balance,
  durationsFromLog,
  filesForShard,
  median,
  parseShard,
  specFiles,
  workersFrom,
} from './e2e-shards-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'apps/web');
const DURATIONS = JSON.parse(readFileSync(join(ROOT, 'tooling/e2e-durations.json'), 'utf8'));

/** A throwaway apps/web with these files under it. */
function fakeWeb(files) {
  const root = mkdtempSync(join(tmpdir(), 'e2e-shards-'));
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), '');
  }
  return root;
}
const made = [];
after(() => {
  for (const root of made) rmSync(root, { recursive: true, force: true });
});

describe('specFiles (#657)', () => {
  it('lists a suite’s spec files, sorted, leaving the other suites’ folders and other files out', () => {
    const root = fakeWeb([
      'e2e/b.spec.ts',
      'e2e/a.spec.ts',
      'e2e/deep/c.spec.ts',
      'e2e/support/flows.ts',
      'e2e/extension/x.spec.ts',
      'e2e/release/r.spec.ts',
    ]);
    made.push(root);
    assert.deepEqual(specFiles('website', root), ['a.spec.ts', 'b.spec.ts', 'deep/c.spec.ts']);
    assert.deepEqual(specFiles('extension', root), ['x.spec.ts']);
  });
});

describe('balance (#657)', () => {
  it('puts the slowest file first, each to the least loaded part, so the parts end close together', () => {
    const parts = balance(['a', 'b', 'c', 'd', 'e'], { a: 10, b: 9, c: 8, d: 3, e: 2 }, 2);
    assert.deepEqual(
      parts.map((part) => part.files),
      [
        ['a', 'd', 'e'],
        ['b', 'c'],
      ],
    );
    assert.deepEqual(
      parts.map((part) => part.seconds),
      [15, 17],
    );
  });

  it('beats cutting the list in file order when the slow files sit together, as the brand-* files do', () => {
    const files = ['a1', 'a2', 'a3', 'a4', 'z1', 'z2', 'z3', 'z4'];
    const durations = { a1: 200, a2: 200, a3: 200, a4: 200, z1: 20, z2: 20, z3: 20, z4: 20 };
    const slowest = Math.max(...balance(files, durations, 2).map((part) => part.seconds));
    assert.equal(slowest, 440); // in file order: 800 and 80
  });

  it('runs every file exactly once, whatever the number of parts, a new file at the median', () => {
    const files = ['new.spec.ts', ...Object.keys(DURATIONS.website)];
    for (let count = 1; count <= 12; count++) {
      const parts = balance(files, DURATIONS.website, count);
      assert.equal(parts.length, count);
      assert.deepEqual(parts.flatMap((part) => part.files).sort(), [...files].sort());
    }
    const part = balance(['new', 'old'], { old: 30 }, 2).find((p) => p.files.includes('new'));
    assert.equal(part?.seconds, 30);
  });

  it('gives the same parts for the same input, and counts a file named twice once', () => {
    assert.deepEqual(balance(['b', 'a', 'a'], { a: 5, b: 5 }, 2), balance(['a', 'b'], { a: 5, b: 5 }, 2));
    assert.deepEqual(
      balance(['a', 'b'], { a: 5, b: 5 }, 2).map((part) => part.files),
      [['a'], ['b']],
    );
  });

  it('counts a file’s alone seconds once per worker, since no other test runs beside them (#651)', () => {
    const durations = { a: 100, b: 90, c: 60 };
    // On one worker, alone time is like any other.
    assert.deepEqual(
      balance(['a', 'b', 'c'], durations, 2, { alone: { c: 60 }, workers: 1 }),
      balance(['a', 'b', 'c'], durations, 2),
    );
    // On three, c's 60 s alone keep two workers idle: it counts 60 + 2 × 60 and takes a part of its own.
    const parts = balance(['a', 'b', 'c'], durations, 2, { alone: { c: 60 }, workers: 3 });
    assert.deepEqual(
      parts.map((part) => [part.files, part.seconds]),
      [
        [['c'], 180],
        [['a', 'b'], 190],
      ],
    );
    // An alone time that isn't a positive number counts as none.
    assert.deepEqual(
      balance(['a'], durations, 1, { alone: { a: -5 }, workers: 3 }).map((part) => part.seconds),
      [100],
    );
  });

  it('refuses a number of parts that isn’t a whole number from one up', () => {
    for (const count of [0, -1, 1.5, NaN]) assert.throws(() => balance(['a'], {}, count), /at least one part/);
  });
});

describe('workersFrom (#651)', () => {
  it('reads XOMONI_E2E_WORKERS as a whole number from one, the fallback when unset, and refuses anything else', () => {
    assert.equal(workersFrom(undefined), 1);
    assert.equal(workersFrom(''), 1);
    assert.equal(workersFrom(undefined, 3), 3);
    assert.equal(workersFrom('2', 3), 2);
    assert.equal(workersFrom(' 3 '), 3);
    for (const bad of ['0', '-1', '2.5', 'three', '3; rm -rf /'])
      assert.throws(() => workersFrom(bad), /XOMONI_E2E_WORKERS/);
  });
});

describe('median (#657)', () => {
  it('is the middle duration, ignoring anything that isn’t a positive number, or the default with none', () => {
    assert.equal(median({ a: 1, b: 9, c: 5 }), 5);
    assert.equal(median({ a: 2, b: 4 }), 3);
    assert.equal(median({ a: 0, b: -3, c: Number.NaN, d: 7 }), 7);
    assert.equal(median({}), DEFAULT_SECONDS);
  });
});

describe('parseShard and filesForShard (#657)', () => {
  it('reads i/n and refuses anything else', () => {
    assert.deepEqual(parseShard('2/8'), { index: 2, count: 8 });
    for (const bad of ['0/8', '9/8', '1/0', '2', 'a/b', '', '1/8; rm -rf /'])
      assert.throws(() => parseShard(bad), /Not a part/);
  });

  it('refuses an unknown suite, and a part left with no file, which Playwright would read as every file', () => {
    const root = fakeWeb(['e2e/a.spec.ts']);
    made.push(root);
    assert.deepEqual(filesForShard('website', '1/1', root, {}), ['a.spec.ts']);
    assert.throws(() => filesForShard('website', '2/2', root, {}), /has no file/);
    assert.throws(() => filesForShard('both', '1/1', root, {}), /Unknown suite/);
  });

  it('weighs the alone seconds the durations record by the workers it is given (#651)', () => {
    const root = fakeWeb(['e2e/a.spec.ts', 'e2e/b.spec.ts', 'e2e/c.spec.ts']);
    made.push(root);
    const durations = {
      website: { 'a.spec.ts': 100, 'b.spec.ts': 90, 'c.spec.ts': 60 },
      [aloneKey('website')]: { 'c.spec.ts': 60 },
    };
    assert.deepEqual(filesForShard('website', '1/2', root, durations), ['a.spec.ts']);
    assert.deepEqual(filesForShard('website', '1/2', root, durations, 3), ['c.spec.ts']);
  });
});

describe('durationsFromLog (#657)', () => {
  it('sums each file’s tests per suite, in seconds, from the e2e parts’ lines, counting a retry, ignoring Edge', () => {
    const log = [
      'e2e (website-1)\tBrowser tests (website-1)\t2026-12-11T04:00:00Z   ✓    1 [chromium] › e2e/auth.spec.ts:10:3 › signs in (4.5s)',
      'e2e (website-1)\tBrowser tests (website-1)\t2026-12-11T04:00:01Z   ✘    2 [chromium] › e2e/auth.spec.ts:20:3 › fails (500ms)',
      'e2e (website-1)\tBrowser tests (website-1)\t2026-12-11T04:00:02Z   ✓    3 [chromium] › e2e/auth.spec.ts:20:3 › fails (retry #1) (1.0m)',
      'e2e (extension-2)\tBrowser tests (extension-2)\t2026-12-11T04:00:03Z   ✓    4 [chromium] › e2e/extension/run.spec.ts:5:5 › runs (2s)',
      'e2e-edge (website-1)\tBrowser tests in Edge\t2026-12-11T04:00:04Z   ✓    5 [msedge] › e2e/auth.spec.ts:10:3 › signs in (99s)',
      'verify\tunit tests\t✓ something.spec.ts (3s)',
    ].join('\n');
    assert.deepEqual(durationsFromLog(log), {
      website: { 'auth.spec.ts': 65 },
      extension: { 'run.spec.ts': 2 },
      'website-alone': {},
      'extension-alone': {},
    });
  });

  it('records the tests tagged @alone again under <suite>-alone, and no other tag (#651)', () => {
    const log = [
      'e2e (website-2)\tBrowser tests (website-2)\t2026-12-11T04:00:00Z   ✓    1 [chromium] › e2e/pricing.spec.ts:90:3 › before sales open (#422) › S422-01 a visitor sees the plans @alone @task-422 (4.5s)',
      'e2e (website-2)\tBrowser tests (website-2)\t2026-12-11T04:00:01Z   ✓    2 [chromium] › e2e/pricing.spec.ts:120:3 › S422-02 buys @task-422 @alone (1.5s)',
      'e2e (website-2)\tBrowser tests (website-2)\t2026-12-11T04:00:02Z   ✓    3 [chromium] › e2e/auth.spec.ts:10:3 › signs in @alone-ish (2s)',
    ].join('\n');
    const durations = durationsFromLog(log);
    assert.deepEqual(durations.website, { 'auth.spec.ts': 2, 'pricing.spec.ts': 6 });
    assert.deepEqual(durations['website-alone'], { 'pricing.spec.ts': 6 });
  });
});

describe("the repository's plan (#657)", () => {
  it('has a duration for most spec files, and every CI part runs at least one file', () => {
    for (const suite of ['website', 'extension']) {
      const files = specFiles(suite, WEB);
      const known = files.filter((file) => file in (DURATIONS[suite] ?? {}));
      assert.ok(known.length >= files.length * 0.8, `${suite}: refresh tooling/e2e-durations.json`);
      const all = [];
      for (let i = 1; i <= SHARDS[suite]; i++)
        all.push(...filesForShard(suite, `${String(i)}/${String(SHARDS[suite])}`, WEB, DURATIONS));
      assert.deepEqual(all.sort(), files);
    }
  });
});
