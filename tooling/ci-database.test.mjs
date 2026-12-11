// Tests for when CI checks the database (#665): the rule in tooling/ci-database-lib.mjs, and its outputs as
// tooling/ci-changes.mjs writes them for the `changes` job.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DATABASE_PATHS, databaseOutputs, databasePlan, touchesDatabase } from './ci-database-lib.mjs';

const SCRIPT = join(resolve(dirname(fileURLToPath(import.meta.url))), 'ci-changes.mjs');
/** A small website with spec files of both suites, which the `changes` job needs to plan the browser tests (#664). */
const SITE = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/e2e-affected/site.json'), 'utf8'),
).files;

/** Writes the small website into `cwd`. */
function writeSite(cwd) {
  for (const [path, text] of Object.entries(SITE)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
  }
}

describe('which changes the database checks read', () => {
  it('counts the migrations, tests and config, and the generated types', () => {
    for (const path of [
      'supabase/migrations/20261208180000_brand_rater_link_order.sql',
      'supabase/tests/database/exposure.test.sql',
      'supabase/config.toml',
      'packages/db/src/database.types.ts',
      'packages/db/package.json',
    ])
      assert.ok(touchesDatabase(path), path);
  });

  it("counts the workflow that pins the CLI, and what formats the regenerated types: Prettier's version and config", () => {
    for (const path of [
      '.github/workflows/ci.yml',
      'package.json',
      'package-lock.json',
      '.prettierrc.json',
      '.prettierignore',
    ])
      assert.ok(touchesDatabase(path), path);
  });

  it('counts nothing else, and matches a file only as itself, a folder only from its start', () => {
    for (const path of [
      'apps/web/src/app/page.tsx',
      'apps/web/package.json',
      'apps/extension/src/a.ts',
      'packages/bridge/src/index.ts',
      'packages/dbx/a.ts',
      'docs/TECHNICAL.md',
      'tooling/ci-changes-lib.mjs',
      '.github/workflows/nightly.yml',
      'apps/web/supabase/x.sql',
      'apps/web/.prettierrc.json',
    ])
      assert.equal(touchesDatabase(path), false, path);
    assert.ok(DATABASE_PATHS.every((entry) => touchesDatabase(entry.endsWith('/') ? `${entry}x` : entry)));
  });
});

describe('the database plan of a run', () => {
  it('checks the database for every event but a pull request, whatever changed', () => {
    for (const event of ['push', 'merge_group', 'schedule', 'workflow_dispatch']) {
      const decided = databasePlan(event, null);
      assert.equal(decided.needed, true, event);
      assert.match(decided.reason, new RegExp(`A ${event} run checks the database`));
    }
  });

  it("checks it on a pull request that changes what the checks read, or whose files couldn't be read", () => {
    assert.equal(databasePlan('pull_request', ['docs/a.md', 'supabase/config.toml']).needed, true);
    assert.match(databasePlan('pull_request', ['supabase/config.toml']).reason, /changes supabase\/config\.toml/);
    assert.match(databasePlan('pull_request', ['supabase/a.sql', 'packages/db/b.ts']).reason, /changes 2 files/);
    const unknown = databasePlan('pull_request', null);
    assert.equal(unknown.needed, true);
    assert.match(unknown.reason, /couldn't be read/);
  });

  it('skips it on a pull request that changes nothing the checks read, and says they run on main', () => {
    for (const files of [[], ['apps/web/src/a.tsx', 'docs/a.md'], ['apps/extension/src/a.ts']]) {
      const decided = databasePlan('pull_request', files);
      assert.equal(decided.needed, false, JSON.stringify(files));
      assert.match(decided.reason, /run on main after the merge/);
    }
  });

  it('writes the outputs the workflow reads: database, true or false, and the note the gate shows', () => {
    assert.deepEqual(databaseOutputs({ needed: true, reason: 'why' }).split('\n'), [
      'database=true',
      'database-note=why',
    ]);
    assert.deepEqual(databaseOutputs({ needed: false, reason: 'not' }).split('\n'), [
      'database=false',
      'database-note=not',
    ]);
  });
});

describe('tooling/ci-changes.mjs writes the database plan beside the browser tests', () => {
  /** Runs the script in `cwd` for `event` with `pr` in the event file; returns its outputs and the job's summary. */
  function run(cwd, event, pr) {
    const dir = mkdtempSync(join(tmpdir(), 'xomoni-ci-database-'));
    try {
      const eventPath = join(dir, 'event.json');
      writeFileSync(eventPath, JSON.stringify(pr ? { pull_request: pr } : {}));
      const output = join(dir, 'output');
      const summary = join(dir, 'summary');
      const result = spawnSync(process.execPath, [SCRIPT], {
        cwd,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          GITHUB_EVENT_NAME: event,
          GITHUB_EVENT_PATH: eventPath,
          GITHUB_OUTPUT: output,
          GITHUB_STEP_SUMMARY: summary,
        },
      });
      assert.equal(result.status, 0, result.stderr);
      const values = Object.fromEntries(
        readFileSync(output, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
      );
      return { values, summary: readFileSync(summary, 'utf8') };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /** A repository with a base commit and a branch that changes `files`; the git variables of a hook are cleared. */
  function repository(files) {
    const cwd = mkdtempSync(join(tmpdir(), 'xomoni-ci-database-repo-'));
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
    const git = (...args) => {
      const result = spawnSync('git', args, { cwd, encoding: 'utf8', env });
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
    writeSite(cwd);
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    const base = git('rev-parse', 'HEAD');
    for (const file of files) write(file);
    git('add', '.');
    git('commit', '-q', '-m', 'change');
    return { cwd, base, head: git('rev-parse', 'HEAD') };
  }

  it('runs the checks for a pull request that changes a migration, and not for one that changes the website', () => {
    for (const [files, needed] of [
      [['supabase/migrations/1_a.sql'], 'true'],
      [['apps/web/src/modules/landing/ui/hero.tsx'], 'false'],
    ]) {
      const { cwd, base, head } = repository(files);
      try {
        const { values, summary } = run(cwd, 'pull_request', { base: { sha: base }, head: { sha: head } });
        assert.equal(values.database, needed, files[0]);
        assert.ok(values['database-note'], files[0]);
        assert.match(summary, /### Database checks in this run\n\n/);
        // The browser tests' outputs are still there.
        assert.ok('parts' in values && 'edge-parts' in values);
      } finally {
        rmSync(cwd, { recursive: true, force: true });
      }
    }
  });

  it("runs them for a push without reading git, and for a pull request whose files can't be read", () => {
    const cwd = mkdtempSync(join(tmpdir(), 'xomoni-ci-database-nogit-'));
    writeSite(cwd);
    try {
      assert.equal(run(cwd, 'push', null).values.database, 'true');
      const missing = { base: { sha: 'a'.repeat(40) }, head: { sha: 'b'.repeat(40) } };
      assert.equal(run(cwd, 'pull_request', missing).values.database, 'true');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
