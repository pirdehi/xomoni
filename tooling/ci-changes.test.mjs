// Tests for the `changes` job of CI (#563, ADR-0055): the rules in tooling/ci-changes-lib.mjs, and
// tooling/ci-changes.mjs run as the job runs it, on a pull request in a throwaway git repository.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  EDGE_ON_MAIN,
  SHARDS,
  SUITES,
  isDocumentation,
  outputs,
  parts,
  plan,
  pullRequestCommits,
  suitesFor,
  summary,
} from './ci-changes-lib.mjs';

/** The environment without git's GIT_* variables, so a test repository's git never reaches the real one (a hook sets GIT_DIR). */
const withoutGitVars = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

const SCRIPT = join(resolve(dirname(fileURLToPath(import.meta.url))), 'ci-changes.mjs');
const BOTH = ['website', 'extension'];

describe('which suites a changed file can affect', () => {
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

describe('the plan of a run', () => {
  it('runs everything, in both browsers, for every event but a pull request', () => {
    for (const event of ['push', 'merge_group', 'schedule', 'workflow_dispatch', 'workflow_call']) {
      for (const files of [null, [], ['docs/a.md']]) {
        const decided = plan(event, files);
        assert.deepEqual(decided.chromium, BOTH, event);
        assert.deepEqual(decided.edge, BOTH, event);
      }
    }
  });

  it('runs no test in Edge on a pull request, whatever it changes', () => {
    for (const files of [null, [], ['docs/a.md'], ['apps/web/src/a.ts'], ['package-lock.json']])
      assert.deepEqual(plan('pull_request', files).edge, []);
  });

  it('runs what the files can affect on a pull request, and both when they are unknown', () => {
    const chromium = (files) => plan('pull_request', files).chromium;
    assert.deepEqual(chromium(['docs/TESTING.md', 'README.md']), []);
    assert.deepEqual(chromium([]), []);
    assert.deepEqual(chromium(['apps/web/src/a.tsx', 'docs/a.md']), ['website']);
    assert.deepEqual(chromium(['apps/extension/src/a.ts', 'apps/web/e2e/extension/a.spec.ts']), ['extension']);
    assert.deepEqual(chromium(['apps/extension/src/a.ts', 'apps/web/src/a.tsx']), BOTH);
    assert.deepEqual(chromium(['apps/web/src/a.tsx', 'supabase/config.toml']), BOTH);
    assert.deepEqual(chromium(null), BOTH);
  });

  it('says why, in a sentence', () => {
    assert.match(plan('push', null).reason, /push run tests everything/);
    assert.match(plan('pull_request', ['docs/a.md']).reason, /only documentation/);
    assert.match(plan('pull_request', ['apps/web/a.ts']).reason, /only the website/);
    assert.match(plan('pull_request', ['apps/extension/a.ts']).reason, /only the extension/);
    assert.match(plan('pull_request', ['package.json']).reason, /both/);
    assert.match(plan('pull_request', null).reason, /couldn't be read/);
  });
});

describe('the matrices', () => {
  it('gives each suite its shards, 1/N to N/N, each once, named <suite>-<n>', () => {
    const rows = parts(BOTH);
    for (const suite of SUITES) {
      const mine = rows.filter((row) => row.suite === suite);
      assert.equal(mine.length, SHARDS[suite]);
      mine.forEach((row, i) => {
        assert.equal(row.part, `${suite}-${String(i + 1)}`);
        assert.equal(row.shard, `${String(i + 1)}/${String(SHARDS[suite])}`);
      });
    }
    assert.deepEqual(Object.keys(rows[0]), ['part', 'suite', 'shard']);
  });

  it("splits the website's tests over ten shards and the extension's over four (#649)", () => {
    assert.deepEqual(SHARDS, { website: 10, extension: 4 });
  });

  it('gives no row for a suite that is not run, and the website first whatever the order asked', () => {
    assert.deepEqual(parts([]), []);
    assert.ok(parts(['extension']).every((row) => row.suite === 'extension'));
    assert.equal(parts(['extension', 'website'])[0].part, 'website-1');
  });

  it('writes the outputs the workflow reads, the matrices as JSON on one line', () => {
    const lines = outputs(plan('pull_request', ['apps/web/a.ts'])).split('\n');
    assert.deepEqual(
      lines.map((line) => line.slice(0, line.indexOf('='))),
      ['parts', 'edge-parts', 'note', 'edge-note'],
    );
    const value = (name) => lines.find((line) => line.startsWith(`${name}=`)).slice(name.length + 1);
    assert.deepEqual(JSON.parse(value('parts')), parts(['website']));
    assert.equal(value('edge-parts'), '[]');
    assert.equal(value('edge-note'), EDGE_ON_MAIN);
    assert.match(value('note'), /only the website/);

    const all = outputs(plan('merge_group', null)).split('\n');
    assert.equal(all[0], `parts=${JSON.stringify(parts(BOTH))}`);
    assert.equal(all[1], `edge-parts=${JSON.stringify(parts(BOTH))}`);
    assert.doesNotMatch(all[3], /not on a pull request/);
  });

  it('summarises the plan for the job page', () => {
    const text = summary(plan('pull_request', ['apps/extension/a.ts']), ['apps/extension/a.ts']);
    assert.match(text, /Chromium \(`e2e`\): `extension-1`, `extension-2`, `extension-3`, `extension-4`$/m);
    assert.match(text, /Edge \(`e2e-edge`\): none\. Edge runs on every push to main/);
    assert.match(text, /From 1 changed file\./);
    assert.match(summary(plan('pull_request', []), []), /Chromium \(`e2e`\): none/);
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
  function run(cwd, event, pr) {
    const dir = mkdtempSync(join(tmpdir(), 'xomoni-ci-changes-'));
    try {
      const eventPath = join(dir, 'event.json');
      writeFileSync(eventPath, JSON.stringify(pr ? { pull_request: pr } : {}));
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

  /** A repository with a base commit on main and a branch that changes `files` after main moved on. */
  function repository(files) {
    const cwd = mkdtempSync(join(tmpdir(), 'xomoni-ci-repo-'));
    const git = (...args) => {
      const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: withoutGitVars() });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    const write = (path) => {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), `${path} ${String(Math.random())}\n`);
    };
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    write('README.md');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    git('switch', '-q', '-c', 'change');
    for (const file of files) write(file);
    git('add', '.');
    git('commit', '-q', '-m', 'change');
    const head = git('rev-parse', 'HEAD');
    // main moves on with a change the pull request doesn't make: three dots leave it out.
    git('switch', '-q', 'main');
    write('apps/extension/src/later.ts');
    git('add', '.');
    git('commit', '-q', '-m', 'later on main');
    return { cwd, base: git('rev-parse', 'HEAD'), head };
  }

  it("runs only the website's suite for a pull request that changes the website, and nothing in Edge", () => {
    const { cwd, base, head } = repository(['apps/web/src/a.tsx', 'docs/a.md']);
    try {
      const { status, values, summary: page } = run(cwd, 'pull_request', { base: { sha: base }, head: { sha: head } });
      assert.equal(status, 0);
      assert.deepEqual(JSON.parse(values.parts), parts(['website']));
      assert.equal(values['edge-parts'], '[]');
      assert.equal(values['edge-note'], EDGE_ON_MAIN);
      assert.match(page, /From 2 changed files\./);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('runs nothing for a pull request that changes only documentation', () => {
    const { cwd, base, head } = repository(['docs/a.md', 'apps/web/README.md']);
    try {
      const { status, values } = run(cwd, 'pull_request', { base: { sha: base }, head: { sha: head } });
      assert.equal(status, 0);
      assert.equal(values.parts, '[]');
      assert.equal(values['edge-parts'], '[]');
      assert.match(values.note, /only documentation/);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("runs both, with a warning, when git can't compare the commits", () => {
    const { cwd } = repository(['docs/a.md']);
    try {
      const missing = { base: { sha: 'a'.repeat(40) }, head: { sha: 'b'.repeat(40) } };
      const { status, stdout, values } = run(cwd, 'pull_request', missing);
      assert.equal(status, 0);
      assert.match(stdout, /::warning title=changes::Can't read the changed files/);
      assert.deepEqual(JSON.parse(values.parts), parts(BOTH));
      assert.equal(values['edge-parts'], '[]');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('runs everything in both browsers for a push, the merge queue or a schedule, without reading git', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'xomoni-ci-nogit-'));
    try {
      for (const event of ['push', 'merge_group', 'schedule']) {
        const { status, values } = run(cwd, event, null);
        assert.equal(status, 0, event);
        assert.deepEqual(JSON.parse(values.parts), parts(BOTH), event);
        assert.deepEqual(JSON.parse(values['edge-parts']), parts(BOTH), event);
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('refuses to guess the event', () => {
    const result = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: { PATH: process.env.PATH } });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /GITHUB_EVENT_NAME is not set/);
  });
});
