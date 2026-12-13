// Tests for the `changes` job of CI (#563, #664, ADR-0055): the rules in tooling/ci-changes-lib.mjs, the parts sized to
// the selected files, and tooling/ci-changes.mjs run as the job runs it, on a pull request in a throwaway git repository
// holding the small apps/web of tooling/fixtures/e2e-affected/site.json.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  E2E_LABEL,
  EDGE_ON_MAIN,
  MAIN,
  PART_SECONDS,
  SHARDS,
  SUITES,
  WEBSITE_WORKERS,
  WORKERS,
  balanceOptions,
  isDocumentation,
  lastTested,
  outputs,
  partCount,
  plan,
  pullRequestCommits,
  pushCommits,
  rows,
  secondsOf,
  suitesFor,
  summary,
} from './ci-changes-lib.mjs';
import { SPEC_DIRS, buildGraph } from './e2e-affected-lib.mjs';
import { filesForShard, specFiles } from './e2e-shards-lib.mjs';

/** The environment without git's GIT_* variables, so a test repository's git never reaches the real one (a hook sets GIT_DIR). */
const withoutGitVars = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = join(ROOT, 'apps/web');
const SCRIPT = join(ROOT, 'tooling/ci-changes.mjs');
const BOTH = ['website', 'extension'];

describe("which suites a file the graph can't place runs whole", () => {
  it('runs neither for documentation: docs/, and Markdown anywhere outside a fixtures folder', () => {
    for (const path of [
      'docs/QUALITY-GATES.md',
      'docs/adr/0054-x.md',
      'docs/features.json',
      'docs/reports/2026-12/diagram.svg',
      'README.md',
      'CHANGELOG.md',
      'apps/web/src/modules/brand/README.md',
      'apps/extension/AGENTS.md',
      'supabase/README.md',
      'packages/bridge/README.md',
      '.github/pull_request_template.md',
    ]) {
      assert.ok(isDocumentation(path), path);
      assert.deepEqual(suitesFor(path), [], path);
    }
  });

  it('counts a Markdown file under fixtures/ as code: a test reads it', () => {
    // The brand AI's prompts, which the website's tests serve to the fake model (e2e/support/brand-ai.ts).
    const prompt = 'apps/web/test/fixtures/brand-seed/prompts/book.story.md';
    assert.equal(isDocumentation(prompt), false);
    assert.deepEqual(suitesFor(prompt), ['website']);
    assert.deepEqual(suitesFor('apps/web/e2e/fixtures/x/notes.md'), BOTH);
  });

  it("runs the website's suite for apps/web outside the extension's specs and what both share", () => {
    for (const path of [
      'apps/web/src/modules/landing/ui/hero.tsx',
      'apps/web/src/app/page.tsx',
      'apps/web/public/screens/overview.png',
      'apps/web/e2e/home.spec.ts',
      'apps/web/e2e/release/update.spec.ts',
      'apps/web/next.config.ts',
      'apps/web/test/fakes/polar.ts',
    ])
      assert.deepEqual(suitesFor(path), ['website'], path);
  });

  it("runs the extension's suite for apps/extension and apps/web/e2e/extension", () => {
    for (const path of [
      'apps/extension/src/background/sw.ts',
      'apps/extension/package.json',
      'apps/extension/public/manifest.json',
      'apps/web/e2e/extension/vault.spec.ts',
    ])
      assert.deepEqual(suitesFor(path), ['extension'], path);
  });

  it("runs both for what both suites share: the e2e helpers and fixtures, Playwright's configs and package", () => {
    for (const path of [
      'apps/web/e2e/support/extension.ts',
      'apps/web/e2e/support/a11y.ts',
      'apps/web/e2e/fixtures/x/graphql/UserTweets.json',
      'apps/web/playwright.config.ts',
      'apps/web/playwright.extension.config.ts',
      'apps/web/package.json',
      'apps/web/tsconfig.json',
    ])
      assert.deepEqual(suitesFor(path), BOTH, path);
  });

  it('runs both for packages, supabase, the lockfile, root configs, .github and tooling', () => {
    for (const path of [
      'packages/bridge/src/index.ts',
      'supabase/migrations/20261204000000_x.sql',
      'supabase/config.toml',
      'package-lock.json',
      'package.json',
      'tsconfig.base.json',
      'eslint.config.mjs',
      '.github/workflows/ci.yml',
      '.github/CODEOWNERS',
      'tooling/ci-changes-lib.mjs',
      'LICENSE',
    ])
      assert.deepEqual(suitesFor(path), BOTH, path);
  });

  it('runs both for a path no rule names', () => {
    for (const path of ['apps/mobile/src/app.ts', 'new-folder/thing.ts', '.nvmrc', 'apps/webby/x.ts'])
      assert.deepEqual(suitesFor(path), BOTH, path);
  });
});

/** The fixture's apps/web (tooling/fixtures/e2e-affected/site.json), its graph and its spec files, as `plan` takes them. */
const FIXTURE = JSON.parse(readFileSync(join(ROOT, 'tooling/fixtures/e2e-affected/site.json'), 'utf8')).files;
const GRAPH = buildGraph(new Map(Object.entries(FIXTURE)));
const SPECS = Object.fromEntries(
  Object.entries(GRAPH.specs).map(([suite, paths]) => [
    suite,
    paths.map((path) => path.slice(SPEC_DIRS[suite].dir.length)),
  ]),
);
const CONTEXT = { specs: SPECS, durations: {}, graph: GRAPH };
/** A pull request with the `e2e` label (ADR-0068): it runs the files its change can affect, before the merge. */
const OPT_IN = { optIn: true };
/** The labels of a pull request that carries `e2e`, as GitHub's event file lists them. */
const LABELLED = [{ name: 'e2e' }];
const suitesOf = (runs) => runs.map((run) => run.suite);

describe('the plan of a run', () => {
  it("runs every file, in both browsers, in each suite's SHARDS, for every event but a pull request", () => {
    for (const event of ['push', 'merge_group', 'schedule', 'workflow_dispatch', 'workflow_call']) {
      for (const files of [null, [], ['docs/a.md']]) {
        const decided = plan(event, files, CONTEXT);
        assert.deepEqual(suitesOf(decided.chromium), BOTH, event);
        assert.deepEqual(suitesOf(decided.edge), BOTH, event);
        for (const run of decided.chromium) {
          assert.deepEqual(run.files, SPECS[run.suite], event);
          assert.equal(run.parts, Math.min(SHARDS[run.suite], SPECS[run.suite].length));
          assert.equal(run.whole, true);
        }
      }
    }
  });

  it('runs no test in Edge on a pull request, whatever it changes', () => {
    for (const files of [null, [], ['docs/a.md'], ['apps/web/src/modules/landing/ui/hero.tsx'], ['package-lock.json']])
      assert.deepEqual(plan('pull_request', files, CONTEXT, OPT_IN).edge, []);
  });

  it('runs no browser test on a pull request without the e2e label, and says what the label would run (ADR-0068)', () => {
    for (const files of [
      null,
      [],
      ['docs/a.md'],
      ['apps/web/src/modules/landing/ui/hero.tsx'],
      ['package-lock.json'],
    ]) {
      const decided = plan('pull_request', files, CONTEXT);
      assert.deepEqual([decided.chromium, decided.edge], [[], []], JSON.stringify(files));
      assert.match(
        decided.reason,
        /^Browser tests run on main after the merge \(ADR-0068\): this pull request runs none\./,
      );
    }
    assert.equal(E2E_LABEL, 'e2e');
    assert.match(
      plan('pull_request', ['apps/web/src/modules/landing/ui/hero.tsx'], CONTEXT).reason,
      /With the e2e label, set before a push, it would run 3 of the website's 8 spec files here\.$/,
    );
  });

  it('says whether the change reaches the website, so its build and bundle check run without browser tests', () => {
    const site = (event, files, options) => plan(event, files, CONTEXT, options).site;
    assert.equal(site('pull_request', ['apps/web/src/modules/landing/ui/hero.tsx']), true);
    assert.equal(site('pull_request', ['apps/web/src/modules/landing/ui/hero.tsx'], OPT_IN), true);
    assert.equal(site('pull_request', ['docs/a.md']), false);
    assert.equal(site('pull_request', ['apps/web/e2e/extension/watch.spec.ts']), false);
    assert.equal(site('pull_request', null), true);
    assert.equal(site(MAIN, ['apps/web/src/modules/landing/ui/hero.tsx']), true);
    assert.equal(site(MAIN, ['docs/a.md']), false);
    for (const event of ['push', 'schedule', 'workflow_dispatch']) assert.equal(site(event, null), true);
  });

  it('runs, after a merge on main, the files the merged commits can affect, in Chromium and Edge alike', () => {
    const runs = (files) =>
      plan(MAIN, files, CONTEXT).chromium.map(({ suite, files: chosen, whole }) => [suite, whole, chosen]);
    for (const files of [['apps/web/src/modules/landing/ui/hero.tsx'], ['apps/extension/src/a.ts'], null]) {
      const decided = plan(MAIN, files, CONTEXT);
      assert.deepEqual(decided.edge, decided.chromium, JSON.stringify(files));
    }
    assert.deepEqual(runs(['apps/web/src/modules/landing/ui/hero.tsx']), [
      ['website', false, ['headers.spec.ts', 'home.spec.ts', 'sign-out.spec.ts']],
    ]);
    assert.deepEqual(runs(['docs/a.md']), []);
    assert.deepEqual(runs(null), [
      ['website', true, SPECS.website],
      ['extension', true, SPECS.extension],
    ]);
    const reason = (files) => plan(MAIN, files, CONTEXT).reason;
    assert.match(
      reason(['apps/web/src/modules/landing/ui/hero.tsx']),
      /^After the merge, main runs 3 of the website's 8 spec files in Chromium and Edge; every file runs every night\.$/,
    );
    assert.match(reason(['docs/a.md']), /^This merge changes only documentation/);
    assert.match(reason(null), /couldn't be read: both suites run whole, in Chromium and Edge/);
  });

  it('runs only the spec files a pull request can affect, and both suites whole when its files are unknown', () => {
    const chromium = (files) =>
      plan('pull_request', files, CONTEXT, OPT_IN).chromium.map(({ suite, files: chosen, whole }) => [
        suite,
        whole,
        chosen,
      ]);
    assert.deepEqual(chromium(['docs/TESTING.md', 'README.md']), []);
    assert.deepEqual(chromium([]), []);
    assert.deepEqual(chromium(['apps/web/src/modules/landing/ui/home.test.tsx']), []);
    assert.deepEqual(chromium(['apps/web/src/modules/landing/ui/hero.tsx', 'docs/a.md']), [
      ['website', false, ['headers.spec.ts', 'home.spec.ts', 'sign-out.spec.ts']],
    ]);
    assert.deepEqual(chromium(['apps/web/e2e/extension/watch.spec.ts']), [['extension', false, ['watch.spec.ts']]]);
    assert.deepEqual(chromium(['apps/extension/src/a.ts', 'apps/web/e2e/console.spec.ts']), [
      ['website', false, ['console.spec.ts']],
      ['extension', true, SPECS.extension],
    ]);
    assert.deepEqual(chromium(['apps/web/e2e/console.spec.ts', 'supabase/config.toml']), [
      ['website', true, SPECS.website],
      ['extension', true, SPECS.extension],
    ]);
    assert.deepEqual(chromium(null), [
      ['website', true, SPECS.website],
      ['extension', true, SPECS.extension],
    ]);
  });

  it('says why, in a sentence', () => {
    const reason = (event, files) => plan(event, files, CONTEXT, OPT_IN).reason;
    assert.match(reason('push', null), /push run tests everything/);
    assert.match(reason('pull_request', ['docs/a.md']), /only documentation/);
    assert.match(reason('pull_request', ['apps/web/src/app/sitemap.test.ts']), /nothing a browser test reaches/);
    assert.match(
      reason('pull_request', ['apps/web/e2e/console.spec.ts']),
      /runs 1 of the website's 8 spec files in Chromium; the rest run on main after the merge/,
    );
    assert.match(
      reason('pull_request', ['apps/extension/a.ts']),
      /the whole extension suite in Chromium; the rest run on main/,
    );
    assert.match(
      reason('pull_request', ['package.json']),
      /the whole website suite and the whole extension suite in Chromium\.$/,
    );
    assert.match(reason('pull_request', null), /couldn't be read/);
  });
});

describe('the parts, sized to the files', () => {
  it("holds WORKERS to the configs' workers, so the parts' size follows them", () => {
    const config = (name) => readFileSync(join(ROOT, 'apps/web', name), 'utf8');
    assert.match(
      config('playwright.extension.config.ts'),
      new RegExp(`\\bworkers: process\\.env\\.CI \\? ${String(WORKERS.extension)}\\b`),
    );
    // The website's config reads WEBSITE_WORKERS from here on CI, through e2e/support/parallel.ts (#651).
    assert.match(config('playwright.config.ts'), /\bworkers: websiteWorkers\(\),/);
    assert.match(
      config('e2e/support/parallel.ts'),
      /import \{ WEBSITE_WORKERS \} from '\.\.\/\.\.\/\.\.\/\.\.\/tooling\/ci-changes-lib\.mjs';/,
    );
    assert.equal(WORKERS.website, WEBSITE_WORKERS);
  });

  it("takes as many parts as the time needs, at least one and at most the suite's SHARDS", () => {
    assert.equal(PART_SECONDS, 270);
    assert.equal(partCount('website', 1), 1);
    assert.equal(partCount('website', WORKERS.website * PART_SECONDS), 1);
    assert.equal(partCount('website', WORKERS.website * PART_SECONDS + 1), 2);
    assert.equal(partCount('website', 1e6), SHARDS.website);
    assert.equal(partCount('extension', 0), 1);
    assert.equal(partCount('extension', 1e6), SHARDS.extension);
  });

  it("counts a file with no recorded time as the median, as the parts' balance does", () => {
    assert.equal(secondsOf('extension', ['a', 'b'], { extension: { a: 10, b: 20 } }), 30);
    assert.equal(secondsOf('extension', ['a', 'new'], { extension: { a: 10, b: 20, c: 30 } }), 30);
    assert.equal(secondsOf('extension', ['new'], {}), 60);
    // A test that runs alone holds every worker (#651): its seconds count once more for each idle one.
    const alone = { extension: { a: 10 }, 'extension-alone': { a: 4 } };
    assert.equal(secondsOf('extension', ['a'], alone), 10 + 4 * (WORKERS.extension - 1));
    assert.deepEqual(balanceOptions('extension', alone), { alone: { a: 4 }, workers: WORKERS.extension });
  });

  it('never makes more parts than files, nor a part with no file', () => {
    const durations = { website: { 'console.spec.ts': 5000 } };
    const decided = plan('pull_request', ['apps/web/e2e/console.spec.ts'], { ...CONTEXT, durations }, OPT_IN);
    assert.equal(decided.chromium[0].parts, 1);
    assert.deepEqual(rows(decided.chromium, durations), [
      { part: 'website-1', suite: 'website', shard: '1/1', files: 'console.spec.ts' },
    ]);
    assert.throws(() => rows([{ suite: 'website', files: [], parts: 1 }], {}), /no spec file/);
  });

  it('gives each part its files, balanced by duration, every selected file once, the website first', () => {
    // Seconds of one worker, times the website's workers, so the parts are the same whatever WEBSITE_WORKERS is.
    const w = WORKERS.website;
    const durations = {
      website: {
        'home.spec.ts': 600 * w,
        'headers.spec.ts': 500 * w,
        'sign-out.spec.ts': 40 * w,
        'pricing.spec.ts': 100 * w,
      },
    };
    const decided = plan(
      'pull_request',
      ['apps/web/src/modules/landing/ui/hero.tsx', 'apps/web/e2e/pricing.spec.ts', 'apps/extension/x.ts'],
      {
        ...CONTEXT,
        durations,
      },
      OPT_IN,
    );
    const matrix = rows(decided.chromium, durations);
    assert.deepEqual(matrix.slice(0, 4), [
      { part: 'website-1', suite: 'website', shard: '1/4', files: 'home.spec.ts' },
      { part: 'website-2', suite: 'website', shard: '2/4', files: 'headers.spec.ts' },
      { part: 'website-3', suite: 'website', shard: '3/4', files: 'pricing.spec.ts' },
      { part: 'website-4', suite: 'website', shard: '4/4', files: 'sign-out.spec.ts' },
    ]);
    assert.deepEqual(
      matrix.slice(4).map((row) => row.part),
      ['extension-1'],
    );
    assert.deepEqual(Object.keys(matrix[0]), ['part', 'suite', 'shard', 'files']);
  });

  it("matches tooling/e2e-shard.mjs's parts on a full run of this repository", () => {
    const durations = JSON.parse(readFileSync(join(ROOT, 'tooling/e2e-durations.json'), 'utf8'));
    const specs = { website: specFiles('website', WEB), extension: specFiles('extension', WEB) };
    const matrix = rows(plan('push', null, { specs, durations }).chromium, durations);
    for (const suite of SUITES) {
      const mine = matrix.filter((row) => row.suite === suite);
      assert.equal(mine.length, SHARDS[suite]);
      for (const row of mine)
        assert.deepEqual(
          row.files.split(','),
          filesForShard(suite, row.shard, WEB, durations, WORKERS[suite]),
          row.part,
        );
    }
  });

  it("splits the website's tests in thirteen parts at most and the extension's in three", () => {
    assert.deepEqual(SHARDS, { website: 13, extension: 3 });
  });

  it('writes the outputs the workflow reads, the matrices as JSON on one line', () => {
    const lines = outputs(plan('pull_request', ['apps/web/e2e/console.spec.ts'], CONTEXT, OPT_IN), {}).split('\n');
    assert.deepEqual(
      lines.map((line) => line.slice(0, line.indexOf('='))),
      ['parts', 'edge-parts', 'note', 'edge-note', 'site'],
    );
    assert.equal(lines.at(-1), 'site=true');
    const value = (name) => lines.find((line) => line.startsWith(`${name}=`)).slice(name.length + 1);
    assert.deepEqual(JSON.parse(value('parts')), [
      { part: 'website-1', suite: 'website', shard: '1/1', files: 'console.spec.ts' },
    ]);
    assert.equal(value('edge-parts'), '[]');
    assert.equal(value('edge-note'), EDGE_ON_MAIN);
    assert.match(value('note'), /1 of the website's 8 spec files/);

    const full = plan('merge_group', null, CONTEXT);
    const all = outputs(full, {}).split('\n');
    assert.equal(all[0], `parts=${JSON.stringify(rows(full.chromium, {}))}`);
    assert.equal(all[1], `edge-parts=${JSON.stringify(rows(full.edge, {}))}`);
    assert.equal(
      JSON.parse(all[0].slice('parts='.length)).length,
      SUITES.reduce((sum, suite) => sum + Math.min(SHARDS[suite], SPECS[suite].length), 0),
    );
    assert.doesNotMatch(all[3], /not on a pull request/);
  });

  it('summarises the plan for the job page: each selected file and why, and that the rest run on main', () => {
    const changed = ['apps/web/src/modules/brand/server/rate.ts', 'apps/web/e2e/extension/watch.spec.ts'];
    const text = summary(plan('pull_request', changed, CONTEXT, OPT_IN), changed, CONTEXT);
    assert.match(text, /Chromium \(`e2e`\): `website-1`, `extension-1`/);
    assert.match(text, /Edge \(`e2e-edge`\): none\. Edge runs on main after each merge/);
    assert.match(text, /#### The website suite: 2 of 8 spec files, in 1 part of about \d+ min of tests/);
    assert.match(
      text,
      /\| `rate\.spec\.ts` \| visits `\/rate\/\[…\]`, which calls `\/api\/rate` \(`src\/modules\/brand\/server\/rate\.ts` reaches it\) \|/,
    );
    assert.match(text, /\| `headers\.spec\.ts` \| names no page of the site/);
    assert.match(text, /The other 6 run on main after the merge, and every night\./);
    assert.match(text, /\| `watch\.spec\.ts` \| changed \|/);
    assert.match(text, /From 2 changed files\./);

    const proxy = ['apps/web/src/proxy.ts'];
    const whole = summary(plan('pull_request', proxy, CONTEXT, OPT_IN), proxy, CONTEXT);
    assert.match(whole, /Every file runs: `src\/proxy\.ts` runs before every request\./);
    assert.match(
      whole,
      /The extension suite doesn't run: nothing here reaches it\. It runs on main after the merge, and every night\./,
    );
    assert.match(summary(plan('pull_request', [], CONTEXT, OPT_IN), [], CONTEXT), /Chromium \(`e2e`\): none/);
    const merged = ['apps/web/src/modules/landing/ui/hero.tsx'];
    const after = summary(plan(MAIN, merged, CONTEXT), merged, CONTEXT, MAIN);
    assert.match(after, /The other 5 run every night\./);
    assert.match(after, /The extension suite doesn't run: nothing here reaches it\. It runs every night\./);
    assert.doesNotMatch(summary(plan('pull_request', merged, CONTEXT), merged, CONTEXT), /suite doesn't run/);
  });
});

describe("the commit main's previous CI run tested (ADR-0068)", () => {
  const [a, b, c, after] = ['a', 'b', 'c', 'f'].map((x) => x.repeat(40));
  const ancestors = new Set([a, b, c]);
  const isAncestor = (sha) => ancestors.has(sha);

  it('takes the newest run that tested an ancestor, passing over cancelled, skipped and foreign runs', () => {
    const runs = [
      { head_sha: after, conclusion: 'success' },
      { head_sha: b, conclusion: 'cancelled' },
      { head_sha: 'e'.repeat(40), conclusion: 'success' },
      { head_sha: c, conclusion: 'skipped' },
      { head_sha: a, conclusion: 'failure' },
      { head_sha: b, conclusion: 'success' },
    ];
    assert.equal(lastTested(runs, after, isAncestor), a, 'a failed run still tested its commit');
  });

  it('gives null when no run tested an ancestor, or the list is odd', () => {
    assert.equal(lastTested([], after, isAncestor), null);
    assert.equal(lastTested(null, after, isAncestor), null);
    assert.equal(lastTested([{ head_sha: 'not a sha', conclusion: 'success' }, {}], after, isAncestor), null);
    assert.equal(lastTested([{ head_sha: 'e'.repeat(40), conclusion: 'success' }], after, isAncestor), null);
  });
});

describe('reading the push to main from the event', () => {
  it('takes the commits before and after', () => {
    const [before, after] = ['a'.repeat(40), 'b'.repeat(40)];
    assert.deepEqual(pushCommits({ before, after }), { before, after });
  });

  it('refuses a push that made the branch, or with something that is no commit', () => {
    const after = 'b'.repeat(40);
    for (const event of [null, {}, { before: '0'.repeat(40), after }, { before: 'main', after }])
      assert.throws(() => pushCommits(event), /no push with a before and an after commit/);
  });
});

describe('reading the pull request from the event', () => {
  const sha = (c) => c.repeat(40);

  it('takes the base and the head', () => {
    const event = { pull_request: { base: { sha: sha('a') }, head: { sha: sha('b') } } };
    assert.deepEqual(pullRequestCommits(event), { base: sha('a'), head: sha('b') });
  });

  it('refuses an event without a pull request, or with something that is no commit', () => {
    for (const event of [
      null,
      {},
      { merge_group: { base_sha: sha('a'), head_sha: sha('b') } },
      { pull_request: { base: { sha: 'main' }, head: { sha: sha('b') } } },
      { pull_request: { base: { sha: sha('a') }, head: { sha: `${sha('b')}; rm -rf /` } } },
    ])
      assert.throws(() => pullRequestCommits(event), /no pull request/);
  });
});

describe('tooling/ci-changes.mjs, as the changes job runs it', () => {
  /** Runs the script in `cwd` for `event`, with `pr` as the event file's pull request; returns its outputs. */
  function run(cwd, event, pr, { env = {}, payload } = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'xomoni-ci-changes-'));
    try {
      const eventPath = join(dir, 'event.json');
      writeFileSync(eventPath, JSON.stringify(payload ?? (pr ? { pull_request: pr } : {})));
      const outputPath = join(dir, 'output');
      const summaryPath = join(dir, 'summary');
      const result = spawnSync(process.execPath, [SCRIPT], {
        cwd,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          GITHUB_EVENT_NAME: event,
          GITHUB_EVENT_PATH: eventPath,
          GITHUB_OUTPUT: outputPath,
          GITHUB_STEP_SUMMARY: summaryPath,
          ...env,
        },
      });
      const read = (path) => {
        try {
          return readFileSync(path, 'utf8');
        } catch {
          return '';
        }
      };
      const values = Object.fromEntries(
        read(outputPath)
          .split('\n')
          .filter(Boolean)
          .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
      );
      return { status: result.status, stdout: result.stdout, values, summary: read(summaryPath) };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /**
   * A repository whose base commit on main holds the fixture's apps/web, and a branch that changes `files` (adds a line
   * to each, or makes it) after main moved on.
   */
  function repository(files) {
    const cwd = mkdtempSync(join(tmpdir(), 'xomoni-ci-repo-'));
    const git = (...args) => {
      const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: withoutGitVars() });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    const write = (path, text) => {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), text);
    };
    const touch = (path) => write(path, `${FIXTURE[path] ?? ''}// ${path} ${String(Math.random())}\n`);
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    write('README.md', 'base\n');
    for (const [path, text] of Object.entries(FIXTURE)) write(path, text);
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    git('switch', '-q', '-c', 'change');
    for (const file of files) touch(file);
    git('add', '.');
    git('commit', '-q', '--allow-empty', '-m', 'change');
    const head = git('rev-parse', 'HEAD');
    // main moves on with a change the pull request doesn't make: three dots leave it out.
    git('switch', '-q', 'main');
    write('apps/extension/src/later.ts', 'later\n');
    git('add', '.');
    git('commit', '-q', '-m', 'later on main');
    const base = git('rev-parse', 'HEAD');
    // The job checks out the pull request's head (GitHub's merge commit, here the branch itself).
    git('switch', '-q', 'change');
    return { cwd, base, head };
  }

  it('runs only the spec files a pull request can affect, each part with its files, nothing in Edge', () => {
    const { cwd, base, head } = repository(['apps/web/src/modules/landing/ui/hero.tsx', 'docs/a.md']);
    try {
      const {
        status,
        values,
        summary: page,
      } = run(cwd, 'pull_request', { base: { sha: base }, head: { sha: head }, labels: LABELLED });
      assert.equal(status, 0);
      assert.deepEqual(JSON.parse(values.parts), [
        { part: 'website-1', suite: 'website', shard: '1/1', files: 'headers.spec.ts,home.spec.ts,sign-out.spec.ts' },
      ]);
      assert.equal(values['edge-parts'], '[]');
      assert.equal(values['edge-note'], EDGE_ON_MAIN);
      assert.match(page, /\| `home\.spec\.ts` \| visits `\/` \(`src\/modules\/landing\/ui\/hero\.tsx` reaches it\) \|/);
      assert.match(page, /The other 5 run on main after the merge/);
      assert.match(page, /From 2 changed files\./);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('runs no browser test for a pull request without the e2e label, yet builds the website it reaches (ADR-0068)', () => {
    const { cwd, base, head } = repository(['apps/web/src/modules/landing/ui/hero.tsx']);
    try {
      const { status, values } = run(cwd, 'pull_request', { base: { sha: base }, head: { sha: head }, labels: [] });
      assert.equal(status, 0);
      assert.equal(values.parts, '[]');
      assert.equal(values['edge-parts'], '[]');
      assert.equal(values.site, 'true');
      assert.match(values.note, /With the e2e label, set before a push, it would run 3 of the website's/);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  /** Runs the script as `run` does, but without blocking, so a fake GitHub API in this process can answer it. */
  function runAsync(cwd, payload, env) {
    const dir = mkdtempSync(join(tmpdir(), 'xomoni-ci-changes-'));
    const eventPath = join(dir, 'event.json');
    writeFileSync(eventPath, JSON.stringify(payload));
    const outputPath = join(dir, 'output');
    return new Promise((done) => {
      let stdout = '';
      const child = spawn(process.execPath, [SCRIPT], {
        cwd,
        env: {
          PATH: process.env.PATH,
          GITHUB_EVENT_NAME: 'push',
          GITHUB_REF: 'refs/heads/main',
          GITHUB_EVENT_PATH: eventPath,
          GITHUB_OUTPUT: outputPath,
          GITHUB_REPOSITORY: 'pirdehi/xomoni',
          ...env,
        },
      });
      child.stdout.on('data', (chunk) => (stdout += chunk));
      child.on('close', (status) => {
        let output = '';
        try {
          output = readFileSync(outputPath, 'utf8');
        } catch {
          // No outputs written.
        }
        rmSync(dir, { recursive: true, force: true });
        const values = Object.fromEntries(
          output
            .split('\n')
            .filter(Boolean)
            .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
        );
        done({ status, stdout, values });
      });
    });
  }

  /** A fake GitHub API on localhost that answers CI's runs with `status` and `body`, and records each request. */
  async function fakeGitHub(status, body) {
    const requests = [];
    const server = createServer((request, response) => {
      requests.push({ url: request.url, auth: request.headers.authorization });
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    });
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    const { port } = server.address();
    return { url: `http://127.0.0.1:${String(port)}`, requests, close: () => server.close() };
  }

  it("starts a push to main from the commit main's previous run tested, so a replaced run's merge is tested", async () => {
    // main: base (tested) → hero change (its run was replaced while it waited) → docs only (this push).
    const { cwd, head } = repository(['apps/web/src/modules/landing/ui/hero.tsx']);
    const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8', env: withoutGitVars() }).stdout.trim();
    const tested = git('rev-parse', `${head}~1`);
    writeFileSync(join(cwd, 'docs-only.md'), 'docs\n');
    git('add', '.');
    git('commit', '-q', '-m', 'docs only');
    const after = git('rev-parse', 'HEAD');
    const github = await fakeGitHub(200, { workflow_runs: [{ head_sha: tested, conclusion: 'success' }] });
    try {
      const pushed = { before: head, after };
      const { status, stdout, values } = await runAsync(cwd, pushed, {
        GITHUB_TOKEN: 'a-token',
        GITHUB_API_URL: github.url,
      });
      assert.equal(status, 0, stdout);
      assert.match(stdout, /From the commit main's previous CI run tested, \w{7}, to \w{7}\./);
      const files = JSON.parse(values.parts).flatMap((row) => row.files.split(','));
      assert.deepEqual(files.sort(), ['headers.spec.ts', 'home.spec.ts', 'sign-out.spec.ts']);
      assert.equal(github.requests.length, 1);
      assert.match(
        github.requests[0].url,
        /^\/repos\/pirdehi\/xomoni\/actions\/workflows\/ci\.yml\/runs\?branch=main&event=push&status=completed/,
      );
      assert.equal(github.requests[0].auth, 'Bearer a-token');

      // When GitHub can't tell, it starts from the push's own before, and says so: here, documentation only.
      github.close();
      const failing = await fakeGitHub(500, { message: 'down' });
      const fallback = await runAsync(cwd, pushed, { GITHUB_TOKEN: 'a-token', GITHUB_API_URL: failing.url });
      failing.close();
      assert.equal(fallback.status, 0);
      assert.match(
        fallback.stdout,
        /::warning title=changes::Can't read main's earlier CI runs \(Error: GitHub answered 500\)/,
      );
      assert.equal(fallback.values.parts, '[]');
    } finally {
      github.close();
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('runs, for a push to main, the files the pushed commits can affect, in Chromium and Edge', () => {
    const { cwd, head } = repository(['apps/web/src/modules/landing/ui/hero.tsx']);
    try {
      const parent = spawnSync('git', ['rev-parse', `${head}~1`], { cwd, encoding: 'utf8', env: withoutGitVars() });
      const pushed = { before: parent.stdout.trim(), after: head };
      const main = { env: { GITHUB_REF: 'refs/heads/main' }, payload: pushed };
      const { status, values } = run(cwd, 'push', null, main);
      assert.equal(status, 0);
      const files = (name) =>
        JSON.parse(values[name])
          .flatMap((row) => row.files.split(','))
          .sort();
      assert.deepEqual(files('parts'), ['headers.spec.ts', 'home.spec.ts', 'sign-out.spec.ts']);
      assert.deepEqual(files('edge-parts'), files('parts'));
      assert.equal(values.site, 'true');
      assert.match(values.note, /^After the merge, main runs 3 of the website's/);
      // A tag's push, as a release makes, still runs everything.
      const tag = run(cwd, 'push', null, { env: { GITHUB_REF: 'refs/tags/v1.0.0' }, payload: pushed });
      assert.equal(
        JSON.parse(tag.values.parts).flatMap((row) => row.files.split(',')).length,
        SPECS.website.length + SPECS.extension.length,
      );
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('runs the whole suite for what the graph sends there', () => {
    const { cwd, base, head } = repository(['apps/web/src/proxy.ts']);
    try {
      const {
        status,
        values,
        summary: page,
      } = run(cwd, 'pull_request', { base: { sha: base }, head: { sha: head }, labels: LABELLED });
      assert.equal(status, 0);
      const matrix = JSON.parse(values.parts);
      assert.ok(matrix.every((row) => row.suite === 'website'));
      assert.deepEqual(matrix.flatMap((row) => row.files.split(',')).sort(), SPECS.website);
      assert.match(page, /Every file runs: `src\/proxy\.ts` runs before every request\./);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('runs nothing for a pull request that changes only documentation', () => {
    const { cwd, base, head } = repository(['docs/a.md', 'apps/web/README.md']);
    try {
      const { status, values } = run(cwd, 'pull_request', {
        base: { sha: base },
        head: { sha: head },
        labels: LABELLED,
      });
      assert.equal(status, 0);
      assert.equal(values.parts, '[]');
      assert.equal(values['edge-parts'], '[]');
      assert.match(values.note, /only documentation/);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("runs both suites whole, with a warning, when git can't compare the commits", () => {
    const { cwd } = repository(['docs/a.md']);
    try {
      const missing = { base: { sha: 'a'.repeat(40) }, head: { sha: 'b'.repeat(40) }, labels: LABELLED };
      const { status, stdout, values } = run(cwd, 'pull_request', missing);
      assert.equal(status, 0);
      assert.match(stdout, /::warning title=changes::Can't read the changed files/);
      const matrix = JSON.parse(values.parts);
      assert.deepEqual([...new Set(matrix.map((row) => row.suite))], BOTH);
      assert.deepEqual(
        matrix
          .filter((r) => r.suite === 'website')
          .flatMap((r) => r.files.split(','))
          .sort(),
        SPECS.website,
      );
      assert.equal(values['edge-parts'], '[]');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('runs every file in both browsers for a push, the merge queue or a schedule, without reading git', () => {
    const { cwd } = repository([]);
    try {
      for (const event of ['push', 'merge_group', 'schedule']) {
        const { status, values } = run(cwd, event, null);
        assert.equal(status, 0, event);
        for (const output of ['parts', 'edge-parts']) {
          const matrix = JSON.parse(values[output]);
          for (const suite of SUITES)
            assert.deepEqual(
              matrix
                .filter((row) => row.suite === suite)
                .flatMap((row) => row.files.split(','))
                .sort(),
              SPECS[suite],
              `${event} ${output} ${suite}`,
            );
        }
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('fails rather than plan a full run with no spec file: a part with none would run every file', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'xomoni-ci-empty-'));
    try {
      const { status, values } = run(cwd, 'push', null);
      assert.notEqual(status, 0);
      assert.equal(values.parts, undefined);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('refuses to guess the event', () => {
    const result = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: { PATH: process.env.PATH } });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /GITHUB_EVENT_NAME is not set/);
  });

  it('plans the files given with --files, for a look at a change before it is pushed, --e2e as the label', () => {
    const { cwd } = repository([]);
    try {
      const result = spawnSync(process.execPath, [SCRIPT, '--files', 'apps/web/e2e/console.spec.ts', '--e2e'], {
        cwd,
        encoding: 'utf8',
        env: { PATH: process.env.PATH, GITHUB_EVENT_NAME: 'pull_request' },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        result.stdout,
        /parts=\[\{"part":"website-1","suite":"website","shard":"1\/1","files":"console\.spec\.ts"\}\]/,
      );
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
