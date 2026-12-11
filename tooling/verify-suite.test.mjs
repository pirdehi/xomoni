// Tests for tooling/verify-suite-lib.mjs (#662), run by `node --test 'tooling/*.test.mjs'` in `npm run verify`: the
// full suite of `npm run verify`, its split into the groups CI's `verify` runs side by side (every step in exactly one
// group), the unit tests' coverage thresholds that each workspace's step still enforces, and verify's arguments.
// tooling/workflows.test.mjs holds CI's matrix to the same groups.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { EXTENSION_PACKAGING, WEBSITE_BUILD } from './verify-changed-lib.mjs';
import {
  GROUPS,
  WEB_WORKSPACE,
  fullSuite,
  parseArgs,
  readWorkspaces,
  stepsOf,
  unitSteps,
} from './verify-suite-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACES = readWorkspaces(ROOT);
const SUITE = fullSuite(WORKSPACES);
const labels = (steps) => steps.map(({ label }) => label);
const TESTED = WORKSPACES.filter(({ scripts }) => scripts.includes('test'));

/** The package.json of the workspace in `dir`. */
const packageOf = (dir) => JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8'));

describe('the full suite of npm run verify (#656, #662)', () => {
  it('is the checks, the extension and its packaging, the unit tests per workspace, then the website build', () => {
    assert.deepEqual(labels(SUITE), [
      'Formatting',
      'Lint and code documentation',
      'Types',
      'Architecture rules',
      'Documentation',
      'README from the feature registry',
      'Test presence',
      'User scenarios',
      'Sky material: no banned defaults',
      'Tooling tests',
      'No remote code (extension build)',
      ...labels(EXTENSION_PACKAGING),
      ...TESTED.map(({ dir }) => `Unit tests and coverage: ${dir}`),
      ...labels(WEBSITE_BUILD),
    ]);
    assert.ok(
      TESTED.some(({ dir }) => dir === WEB_WORKSPACE),
      'the website has unit tests',
    );
    assert.ok(
      TESTED.some(({ dir }) => dir === 'apps/extension'),
      'the extension has unit tests',
    );
  });

  it("runs each workspace's own test script, as the root's npm test does, and every one of them", () => {
    // `npm test` at the root is every workspace's `test`; the suite runs the same scripts one workspace at a time.
    assert.equal(packageOf('.').scripts.test, 'npm run test --workspaces --if-present');
    for (const { dir } of TESTED) {
      const step = SUITE.find(({ label }) => label === `Unit tests and coverage: ${dir}`);
      assert.deepEqual(step.command, ['npm', 'run', '--silent', 'test', '-w', dir], dir);
    }
    assert.ok(
      WORKSPACES.some(({ scripts }) => !scripts.includes('test')),
      'a workspace with no tests gets no step',
    );
    assert.equal(SUITE.filter(({ label }) => label.startsWith('Unit tests')).length, TESTED.length);
  });

  it("measures coverage in every workspace's tests, against thresholds", () => {
    for (const { dir } of TESTED) {
      const script = packageOf(dir).scripts.test;
      assert.match(script, /^vitest run --coverage\b/, `${dir}: its tests run with coverage`);
      if (/--coverage\.thresholds\.100\b/.test(script)) continue;
      // The apps keep theirs in their Vitest settings (ADR-0017): they only go up.
      const config = ['vite.config.ts', 'vitest.config.mts']
        .map((name) => join(ROOT, dir, name))
        .map((path) => {
          try {
            return readFileSync(path, 'utf8');
          } catch {
            return '';
          }
        })
        .join('\n');
      assert.match(
        config,
        /thresholds: \{ lines: \d+, statements: \d+, branches: \d+, functions: \d+ \}/,
        `${dir}: thresholds`,
      );
    }
  });

  it("fails a workspace's step when its coverage drops below the threshold", () => {
    // packages/bridge's step, as verify runs it, with only one of its test files: the rest of its code goes untested.
    const step = SUITE.find(({ label }) => label === 'Unit tests and coverage: packages/bridge');
    const reports = mkdtempSync(join(tmpdir(), 'xomoni-coverage-'));
    try {
      const [program, ...args] = step.command;
      const run = spawnSync(program, [...args, '--', 'extension-ids', `--coverage.reportsDirectory=${reports}`], {
        cwd: ROOT,
        encoding: 'utf8',
      });
      const output = run.stdout + run.stderr;
      assert.notEqual(run.status, 0, output);
      assert.match(output, /ERROR: Coverage for lines \([\d.]+%\) does not meet global threshold \(100%\)/);
      assert.match(output, /1 passed/, 'the tests it ran passed: only the coverage failed it');
    } finally {
      rmSync(reports, { recursive: true, force: true });
    }
  });
});

describe("the groups CI's verify runs side by side (#662)", () => {
  it('put every step of the suite in exactly one group, in the suite’s order, and leave no group empty', () => {
    const byGroup = Object.keys(GROUPS).map((group) => stepsOf(SUITE, group));
    for (const [i, steps] of byGroup.entries()) assert.ok(steps.length > 0, `${Object.keys(GROUPS)[i]} is empty`);
    const together = byGroup.flat();
    assert.equal(together.length, SUITE.length, 'each step once');
    assert.deepEqual(new Set(together), new Set(SUITE));
    for (const steps of byGroup) {
      const order = steps.map((step) => SUITE.indexOf(step));
      assert.deepEqual(
        order,
        [...order].sort((a, b) => a - b),
      );
    }
    for (const step of SUITE) assert.ok(Object.hasOwn(GROUPS, step.group), `${step.label}: ${step.group}`);
  });

  it('keep a step after the one whose output it needs, in the same group', () => {
    const at = (label) => SUITE.findIndex((step) => step.label === label);
    const needs = [
      ...labels(EXTENSION_PACKAGING).map((label) => [label, 'No remote code (extension build)']),
      [WEBSITE_BUILD[1].label, WEBSITE_BUILD[0].label],
    ];
    for (const [step, before] of needs) {
      assert.ok(at(before) < at(step), `${before} before ${step}`);
      assert.equal(SUITE[at(step)].group, SUITE[at(before)].group, `${step} with ${before}`);
    }
  });

  it("split the slow steps apart: lint, the website's unit tests, the other unit tests, and the rest", () => {
    assert.deepEqual(Object.keys(GROUPS), ['checks', 'lint', 'unit', 'web-unit']);
    assert.deepEqual(labels(stepsOf(SUITE, 'lint')), ['Lint and code documentation']);
    assert.deepEqual(labels(stepsOf(SUITE, 'web-unit')), [`Unit tests and coverage: ${WEB_WORKSPACE}`]);
    assert.deepEqual(
      labels(stepsOf(SUITE, 'unit')),
      TESTED.filter(({ dir }) => dir !== WEB_WORKSPACE).map(({ dir }) => `Unit tests and coverage: ${dir}`),
    );
    assert.ok(labels(stepsOf(SUITE, 'unit')).includes('Unit tests and coverage: apps/extension'));
    assert.ok(stepsOf(SUITE, 'checks').every(({ label }) => !label.startsWith('Unit tests')));
  });

  it("send a new workspace's tests to unit, and none for a workspace without tests", () => {
    const steps = unitSteps([
      { dir: 'apps/web', scripts: ['test'] },
      { dir: 'packages/new', scripts: ['typecheck', 'test'] },
      { dir: 'packages/types-only', scripts: ['typecheck'] },
    ]);
    assert.deepEqual(
      steps.map(({ label, group }) => [label, group]),
      [
        ['Unit tests and coverage: apps/web', 'web-unit'],
        ['Unit tests and coverage: packages/new', 'unit'],
      ],
    );
  });

  it('refuse a group that does not exist', () => {
    assert.throws(() => stepsOf(SUITE, 'units'), /no group "units"; the groups are checks, lint, unit, web-unit/);
    assert.throws(() => stepsOf(SUITE, 'toString'), /no group "toString"/);
  });
});

describe("verify's arguments (#662)", () => {
  it('reads the full suite, the fast mode and a group', () => {
    assert.deepEqual(parseArgs([]), { changed: false, group: null });
    assert.deepEqual(parseArgs(['--changed']), { changed: true, group: null });
    assert.deepEqual(parseArgs(['--group', 'lint']), { changed: false, group: 'lint' });
    assert.deepEqual(parseArgs(['--group=web-unit']), { changed: false, group: 'web-unit' });
  });

  it('refuses a typo, a group without a name, two groups, or a group with --changed', () => {
    const refused = [
      [['--group', 'linting'], /no group "linting"/],
      [['--group'], /--group needs a name/],
      [['--group='], /--group needs a name/],
      [['--group', '--changed'], /--group needs a name/],
      [['--group', 'lint', '--group', 'checks'], /one --group at a time/],
      [['--changed', '--group', 'lint'], /--changed and --group go separately/],
      [['--chnaged'], /unknown argument "--chnaged"/],
      [['lint'], /unknown argument "lint"/],
    ];
    for (const [argv, message] of refused) assert.throws(() => parseArgs(argv), message, argv.join(' '));
  });

  it('stops verify before it runs anything, with the reason and exit code 2', () => {
    const run = spawnSync(process.execPath, [join(ROOT, 'tooling/verify.mjs'), '--group', 'nope'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(run.status, 2);
    assert.match(run.stderr, /verify: no group "nope"; the groups are checks, lint, unit, web-unit\./);
    assert.doesNotMatch(run.stdout, /━━/);
  });
});
