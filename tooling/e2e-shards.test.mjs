// Tests for the split of the browser tests over CI's shards (#649): tooling/e2e-shards-lib.mjs, the record in
// tooling/e2e-durations.json, and tooling/e2e-shards.mjs run as CI's step runs it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SHARDS } from './ci-changes-lib.mjs';
import {
  DEFAULT_SECONDS,
  NOT_SPECS,
  SUITE_DIRS,
  assign,
  durationsFromLog,
  estimates,
  parseShard,
  specFiles,
  updateRecord,
} from './e2e-shards-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'tooling/e2e-shards.mjs');
const RECORD = JSON.parse(readFileSync(join(ROOT, 'tooling/e2e-durations.json'), 'utf8'));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

/** Runs the command line with `args`, the record at `record` if given; returns its status and output. */
function run(args, record) {
  const env = { PATH: process.env.PATH, ...(record ? { XOMONI_E2E_DURATIONS: record } : {}) };
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8', env });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

describe('the spec files of a suite', () => {
  it("leaves out exactly what the website's config ignores, and nothing in the extension's", () => {
    const config = read('apps/web/playwright.config.ts');
    assert.match(config, /^const EXTENSION = 'extension\/\*\*';$/m);
    assert.match(config, /^const RELEASE = 'release\/\*\*';$/m);
    assert.match(config, /^ {2}testIgnore: \[EXTENSION, RELEASE\],$/m);
    assert.deepEqual(NOT_SPECS.website, ['extension/', 'release/']);
    assert.doesNotMatch(read('apps/web/playwright.extension.config.ts'), /testIgnore|testMatch: (?!files)/);
    assert.deepEqual(NOT_SPECS.extension, []);
  });

  it('keeps what Playwright runs by default, sorted', () => {
    const paths = [
      'b.spec.ts',
      'a.spec.ts',
      'nested/c.spec.ts',
      'd.test.mjs',
      'support/helper.ts',
      'extension/x.spec.ts',
      'release/y.spec.ts',
      'fixtures/page.html',
    ];
    assert.deepEqual(specFiles('website', paths), ['a.spec.ts', 'b.spec.ts', 'd.test.mjs', 'nested/c.spec.ts']);
    assert.deepEqual(specFiles('extension', ['x.spec.ts', 'support/extension.ts']), ['x.spec.ts']);
    assert.throws(() => specFiles('mobile', paths), /no suite mobile/);
  });

  it('finds every spec file in the repository, in both suites', () => {
    const website = readdirSync(join(ROOT, 'apps/web', SUITE_DIRS.website)).filter((name) => name.endsWith('.spec.ts'));
    const extension = readdirSync(join(ROOT, 'apps/web', SUITE_DIRS.extension)).filter((name) =>
      name.endsWith('.spec.ts'),
    );
    assert.ok(website.length > 50 && extension.length > 30);
    const { stdout } = run(['plan', 'website', '1']);
    for (const file of website)
      assert.match(stdout, new RegExp(`(?:^|[ ,])${file.replaceAll('.', '\\.')}(?: |$)`, 'm'), file);
  });
});

describe('a shard', () => {
  it('reads i/N', () => {
    assert.deepEqual(parseShard('3/10'), { current: 3, total: 10 });
    assert.deepEqual(parseShard('1/1'), { current: 1, total: 1 });
    for (const text of ['0/3', '4/3', '3', '1/0', 'a/b', '', '1/3/5', '-1/3', undefined])
      assert.throws(() => parseShard(text), /is no shard/, String(text));
  });
});

describe('splitting the files by their durations', () => {
  it('counts a file the record lacks at the median of those it has, or a minute with no record', () => {
    assert.deepEqual(estimates(['a', 'b', 'c', 'new'], { a: 10, b: 30, c: 20 }), { a: 10, b: 30, c: 20, new: 20 });
    assert.deepEqual(estimates(['a', 'b', 'new'], { a: 10, b: 30 }), { a: 10, b: 30, new: 20 });
    assert.deepEqual(estimates(['new'], {}), { new: DEFAULT_SECONDS });
  });

  it('puts every file in exactly one shard', () => {
    const files = Array.from({ length: 23 }, (_, i) => `f${String(i)}.spec.ts`);
    const recorded = Object.fromEntries(files.map((file, i) => [file, (i * 37) % 101]));
    for (const total of [1, 2, 3, 7, 23, 30]) {
      const shards = assign(files, recorded, total);
      assert.equal(shards.length, total);
      assert.deepEqual(shards.flatMap((shard) => shard.files).sort(), [...files].sort(), `${String(total)} shards`);
    }
  });

  it('gives the longest file first to the lightest shard, so the shards end together', () => {
    // By test count, in file order, the first shard would take a and b: 200 seconds against 20.
    const shards = assign(['a', 'b', 'c', 'd', 'e'], { a: 100, b: 100, c: 10, d: 5, e: 5 }, 2);
    assert.deepEqual(
      shards.map(({ files, seconds }) => ({ files, seconds })),
      [
        { files: ['a', 'c'], seconds: 110 },
        { files: ['b', 'd', 'e'], seconds: 110 },
      ],
    );
  });

  it('splits the same way on every runner, whatever order the files come in', () => {
    const recorded = { a: 5, b: 5, c: 5, d: 5 };
    assert.deepEqual(assign(['d', 'c', 'b', 'a'], recorded, 3), assign(['a', 'b', 'c', 'd'], recorded, 3));
    assert.deepEqual(
      assign(['a', 'b', 'c', 'd'], recorded, 3).map((shard) => shard.files),
      [['a', 'd'], ['b'], ['c']],
    );
  });

  it("splits the real suites over CI's shards within a tenth of each other, none empty", () => {
    for (const suite of Object.keys(SUITE_DIRS)) {
      const files = Object.keys(RECORD[suite]);
      const shards = assign(files, RECORD[suite], SHARDS[suite]);
      const seconds = shards.map((shard) => shard.seconds);
      assert.ok(
        shards.every((shard) => shard.files.length > 0),
        suite,
      );
      assert.ok(Math.max(...seconds) <= Math.min(...seconds) * 1.1, `${suite}: ${seconds.join(', ')}`);
    }
  });
});

describe('the record', () => {
  it('holds a whole number of seconds for spec files of each suite, and says where it comes from', () => {
    assert.match(RECORD.source, /CI run/);
    for (const suite of Object.keys(SUITE_DIRS)) {
      const entries = Object.entries(RECORD[suite]);
      assert.ok(entries.length > 30, suite);
      for (const [file, seconds] of entries) {
        assert.deepEqual(specFiles(suite, [file]), [file], `${suite}: ${file}`);
        assert.ok(Number.isInteger(seconds) && seconds >= 0, `${suite}: ${file}`);
      }
      assert.deepEqual(Object.keys(RECORD[suite]), Object.keys(RECORD[suite]).sort(), `${suite}: sorted`);
    }
  });

  it("reads each file's seconds from a CI log: the list reporter's lines, in Chromium, without retries", () => {
    const log = [
      'e2e (website-1)\tBrowser tests\t2026-12-11T01:40:52.48Z   ✓    1 [chromium] › e2e/auth.spec.ts:12:3 › sign-up › S1-01 works @task-1 (6.3s)',
      'e2e (website-1)\tBrowser tests\t2026-12-11T01:40:58.16Z   ✓    2 [chromium] › e2e/auth.spec.ts:30:3 › sign-up › S1-02 (500ms)',
      'e2e (website-1)\tBrowser tests\t2026-12-11T01:41:00.00Z   ✘    3 [chromium] › e2e/home.spec.ts:5:3 › home › S2-01 (1.5m)',
      'e2e (website-1)\tBrowser tests\t2026-12-11T01:42:00.00Z   ✓    4 [chromium] › e2e/home.spec.ts:5:3 › home › S2-01 (retry #1) (2.0s)',
      'e2e (website-1)\tBrowser tests\t2026-12-11T01:42:00.00Z   -    5 [chromium] › e2e/home.spec.ts:9:3 › home › S2-02 (0ms)',
      'e2e-edge (website-1)\tBrowser tests\t2026-12-11T01:42:00.00Z   ✓    1 [msedge] › e2e/auth.spec.ts:12:3 › sign-up › S1-01 (60.0s)',
      'e2e (extension-1)\tBrowser tests\t2026-12-11T01:43:00.00Z   ✓    1 [chromium] › extension/plan.spec.ts:375:3 › the plan › S423-18 (30.9s)',
      'e2e (extension-1)\tBrowser tests\t2026-12-11T01:43:00.00Z   ✓    2 [chromium] › e2e/extension/vault.spec.ts:1:1 › vault (4.6s)',
      '  Running 171 tests using 1 worker',
      '  1 failed',
    ].join('\n');
    assert.deepEqual(durationsFromLog(log, 'website'), { 'auth.spec.ts': 7, 'home.spec.ts': 90 });
    assert.deepEqual(durationsFromLog(log, 'extension'), { 'plan.spec.ts': 31, 'vault.spec.ts': 5 });
    assert.deepEqual(durationsFromLog(log, 'website', 'msedge'), { 'auth.spec.ts': 60 });
    assert.deepEqual(durationsFromLog('', 'website'), {});
  });

  it("takes a run's durations, keeps the record's for the spec files it didn't run, and drops files that are gone", () => {
    const previous = { 'a.spec.ts': 10, 'b.spec.ts': 20, 'gone.spec.ts': 30 };
    const measured = { 'a.spec.ts': 12, 'new.spec.ts': 5 };
    const files = ['new.spec.ts', 'b.spec.ts', 'a.spec.ts', 'unrecorded.spec.ts'];
    const next = updateRecord(previous, measured, files);
    assert.deepEqual(next, { 'a.spec.ts': 12, 'b.spec.ts': 20, 'new.spec.ts': 5 });
    assert.deepEqual(Object.keys(next), ['a.spec.ts', 'b.spec.ts', 'new.spec.ts']);
  });
});

describe('tooling/e2e-shards.mjs, as CI runs it', () => {
  it("prints a shard's files on one line, and what it expects on stderr", () => {
    const { status, stdout, stderr } = run(['files', 'website', `1/${String(SHARDS.website)}`]);
    assert.equal(status, 0, stderr);
    const files = stdout.trim().split(' ');
    assert.ok(files.length > 0 && files.every((file) => file.endsWith('.spec.ts')), stdout);
    assert.equal(stdout.split('\n').filter(Boolean).length, 1);
    assert.match(stderr, /The website's shard 1\/10: \d+ of \d+ spec files, about [\d.]+ min of tests/);
  });

  it('gives every spec file to one shard of the suite, over all its shards', () => {
    for (const suite of Object.keys(SUITE_DIRS)) {
      const total = SHARDS[suite];
      const all = [];
      for (let i = 1; i <= total; i++)
        all.push(
          ...run(['files', suite, `${String(i)}/${String(total)}`])
            .stdout.trim()
            .split(' '),
        );
      const files = run(['plan', suite, '1']).stdout.split(', ')[1].trim().split(' ');
      assert.deepEqual(all.sort(), files.sort(), suite);
      assert.equal(new Set(all).size, all.length, `${suite}: no file twice`);
    }
  });

  it('fails, printing no file, for a shard that would run nothing or a bad argument', () => {
    for (const args of [
      ['files', 'website', '200/200'],
      ['files', 'website', '11/10'],
      ['files', 'website'],
      ['files', 'mobile', '1/2'],
      ['plan', 'website', 'x'],
      ['nothing'],
      [],
    ]) {
      const { status, stdout, stderr } = run(args);
      assert.equal(status, 2, args.join(' '));
      assert.equal(stdout, '', args.join(' '));
      assert.match(stderr, /Usage: node tooling\/e2e-shards\.mjs/);
    }
  });

  it('records the durations from a saved log into the record it is pointed at', () => {
    const dir = mkdtempSync(join(tmpdir(), 'xomoni-e2e-shards-'));
    try {
      const record = join(dir, 'durations.json');
      writeFileSync(
        record,
        JSON.stringify({ source: 'old', website: { 'auth.spec.ts': 1, 'gone.spec.ts': 2 }, extension: {} }),
      );
      const log = join(dir, 'run.log');
      writeFileSync(
        log,
        [
          '  ✓    1 [chromium] › e2e/home.spec.ts:5:3 › home › S2-01 (4.4s)',
          '  ✓    2 [chromium] › extension/plan.spec.ts:375:3 › the plan › S423-18 (30.9s)',
        ].join('\n'),
      );
      const { status, stderr } = run(['record', '--log', log], record);
      assert.equal(status, 0, stderr);
      const written = JSON.parse(readFileSync(record, 'utf8'));
      assert.equal(written.source, `the log ${log}`);
      assert.deepEqual(written.website, { 'auth.spec.ts': 1, 'home.spec.ts': 4 });
      assert.deepEqual(written.extension, { 'plan.spec.ts': 31 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
