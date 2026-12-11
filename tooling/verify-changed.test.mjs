// Tests for tooling/verify-changed-lib.mjs, the fast mode of verify that the pre-push hook runs, run by
// `node --test 'tooling/*.test.mjs'` in `npm run verify`: which steps run for which changed paths, and how the changed
// paths are read from git (deleted and renamed files, untracked ones, a branch with no upstream, no origin/main), and
// when the extension's packaging and the website's build run (#656).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  EXTENSION_PACKAGING,
  TOOLING_WATCH,
  WEBSITE_BUILD,
  WEB_BUILD_ENV,
  WORKSPACE_CONFIG,
  affectedWorkspaces,
  changedFiles,
  gitChanges,
  parseNameStatus,
  planChanged,
} from './verify-changed-lib.mjs';

/** The environment without git's GIT_* variables, so a test repository's git never reaches the real one (a hook sets GIT_DIR). */
const withoutGitVars = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The repository's workspaces, as tooling/verify.mjs reads them. */
const WORKSPACES = [
  { dir: 'apps/extension', name: '@xomoni/extension', deps: ['@xomoni/bridge', '@xomoni/fluent-theme'] },
  { dir: 'apps/web', name: '@xomoni/web', deps: ['@xomoni/bridge', '@xomoni/db', '@xomoni/fluent-theme'] },
  { dir: 'packages/bridge', name: '@xomoni/bridge', deps: [] },
  { dir: 'packages/db', name: '@xomoni/db', deps: [], scripts: ['typecheck'] },
  { dir: 'packages/fluent-theme', name: '@xomoni/fluent-theme', deps: [] },
].map((workspace) => ({ scripts: ['typecheck', 'test'], ...workspace }));

/** The plan for these present (and deleted) paths. */
const plan = (present, deleted = []) => planChanged({ base: 'abc123', present, deleted }, WORKSPACES);

/** The plan's steps as `label → command line`, or `label → skipped: reason`. */
function steps(result) {
  assert.equal(result.full, null);
  return Object.fromEntries(
    result.steps.map(({ label, command, skipped }) => [label, skipped ? `skipped: ${skipped}` : command.join(' ')]),
  );
}

/** The labels of the steps that run. */
const running = (result) => result.steps.filter(({ command }) => command).map(({ label }) => label);

const ALWAYS = [
  'Architecture rules',
  'Documentation',
  'README from the feature registry',
  'Test presence',
  'User scenarios',
  'Sky material: no banned defaults',
];

describe('which steps run for which changes', () => {
  it('runs only the quick repository-wide checks for a docs-only change', () => {
    const result = plan(['docs/ROADMAP.md', 'CONTRIBUTING.md']);
    assert.deepEqual(running(result), ['Formatting', ...ALWAYS, 'Tooling tests']);
    const s = steps(result);
    assert.match(
      s.Formatting,
      /prettier --check --ignore-unknown --no-error-on-unmatched-pattern docs\/ROADMAP.md CONTRIBUTING.md$/,
    );
    assert.equal(s['Lint and code documentation'], 'skipped: no changed script');
    assert.equal(s.Types, 'skipped: no workspace changed');
    // Only the look for a store key in every tracked file.
    assert.equal(s['Tooling tests'], 'node --test tooling/store-api.test.mjs');
    assert.equal(s['No remote code (extension build)'], 'skipped: the extension did not change');
    assert.equal(s['Unit tests: apps/web'], 'skipped: no file its tests can import changed');
    for (const { label } of EXTENSION_PACKAGING) assert.equal(s[label], 'skipped: the extension did not change');
    assert.equal(s['Website build'], 'skipped: nothing the website is built from changed');
    assert.equal(s['No server secret in the browser bundle'], 'skipped: nothing the website is built from changed');
  });

  it("checks one website file: its lint, the website's types and the tests that import it, without coverage", () => {
    const s = steps(plan(['apps/web/src/modules/brand/domain/palette.ts']));
    assert.equal(
      s['Lint and code documentation'],
      'npm exec -- eslint --max-warnings=0 --no-warn-ignored apps/web/src/modules/brand/domain/palette.ts',
    );
    assert.equal(s.Types, 'npm run --silent typecheck -w apps/web');
    assert.equal(
      s['Unit tests: apps/web (related)'],
      'npm exec -w apps/web -- vitest related --run --passWithNoTests src/modules/brand/domain/palette.ts',
    );
    assert.doesNotMatch(s['Unit tests: apps/web (related)'], /coverage/);
    assert.equal(s['Unit tests: apps/extension'], 'skipped: no file its tests can import changed');
    assert.equal(s['No remote code (extension build)'], 'skipped: the extension did not change');
    // The website's source is read by the icon and glyph checks.
    assert.equal(
      s['Tooling tests'],
      'node --test tooling/brand.test.mjs tooling/pr-policy.test.mjs tooling/store-api.test.mjs',
    );
  });

  it('builds the extension for remote code when the extension changed', () => {
    const s = steps(plan(['apps/extension/src/engine/runner.ts']));
    assert.equal(s.Types, 'npm run --silent typecheck -w apps/extension');
    assert.equal(s['No remote code (extension build)'], 'npm run --silent remote-code:check');
    assert.match(
      s['Unit tests: apps/extension (related)'],
      /vitest related --run --passWithNoTests src\/engine\/runner.ts$/,
    );
    assert.match(s['Tooling tests'], /live-queriers.test.mjs/);
    assert.match(s['Tooling tests'], /store-build.test.mjs/);
  });

  it('checks the apps that use a changed package, and passes them its files', () => {
    const s = steps(plan(['packages/bridge/src/reach.ts']));
    assert.equal(s.Types, 'npm run --silent typecheck -w apps/extension -w apps/web -w packages/bridge');
    assert.equal(s['No remote code (extension build)'], 'npm run --silent remote-code:check');
    assert.match(s['Unit tests: apps/web (related)'], / \.\.\/\.\.\/packages\/bridge\/src\/reach.ts$/);
    assert.match(s['Unit tests: apps/extension (related)'], / \.\.\/\.\.\/packages\/bridge\/src\/reach.ts$/);
    assert.match(s['Unit tests: packages/bridge (related)'], / src\/reach.ts$/);
    assert.equal(s['Unit tests: packages/fluent-theme'], 'skipped: no file its tests can import changed');
  });

  it('type-checks a package with no tests, and runs no tests for it', () => {
    const s = steps(plan(['packages/db/src/index.ts']));
    assert.equal(s.Types, 'npm run --silent typecheck -w apps/web -w packages/db');
    assert.ok(!Object.keys(s).some((label) => label.startsWith('Unit tests: packages/db')));
    assert.equal(s['No remote code (extension build)'], 'skipped: the extension did not change');
  });

  it('type-checks for a deleted file, whose importers no longer resolve, but asks no tests about it', () => {
    const s = steps(plan([], ['apps/web/src/shared/ui/old.tsx']));
    assert.equal(s.Formatting, 'skipped: no changed file');
    assert.equal(s['Lint and code documentation'], 'skipped: no changed script');
    assert.equal(s.Types, 'npm run --silent typecheck -w apps/web');
    assert.equal(s['Unit tests: apps/web'], 'skipped: no file its tests can import changed');
  });

  it('formats and lints a renamed file at its new path and type-checks both sides', () => {
    const changes = changedFiles(parseNameStatus('R092\0packages/bridge/src/a.ts\0apps/web/src/shared/a.ts\0'));
    assert.deepEqual(changes, { present: ['apps/web/src/shared/a.ts'], deleted: ['packages/bridge/src/a.ts'] });
    const s = steps(planChanged({ base: 'abc', ...changes }, WORKSPACES));
    assert.match(s.Formatting, / apps\/web\/src\/shared\/a.ts$/);
    assert.match(s['Lint and code documentation'], / apps\/web\/src\/shared\/a.ts$/);
    assert.equal(s.Types, 'npm run --silent typecheck -w apps/extension -w apps/web -w packages/bridge');
    assert.match(s['Unit tests: apps/web (related)'], / src\/shared\/a.ts$/);
  });

  it('runs every tooling test when the tooling or a workflow changed', () => {
    for (const path of [
      'tooling/verify.mjs',
      'tooling/fixtures/a.json',
      '.github/workflows/ci.yml',
      '.githooks/pre-push',
    ]) {
      const s = steps(plan([path]));
      if (path === '.githooks/pre-push')
        assert.equal(s['Tooling tests'], 'node --test tooling/store-api.test.mjs', path);
      else assert.equal(s['Tooling tests'], 'npm run --silent test:tooling', path);
    }
  });

  it('runs the tooling tests that read a changed document', () => {
    assert.equal(
      steps(plan(['docs/STORE-LISTING.md']))['Tooling tests'],
      'node --test tooling/store-api.test.mjs tooling/store-listing.test.mjs',
    );
    assert.equal(
      steps(plan(['docs/features.json']))['Tooling tests'],
      'node --test tooling/readme.test.mjs tooling/release.test.mjs tooling/store-api.test.mjs',
    );
  });

  it('runs the remote-code check when the check itself changed', () => {
    assert.equal(
      steps(plan(['tooling/remote-code-lib.mjs']))['No remote code (extension build)'],
      'npm run --silent remote-code:check',
    );
  });

  it("runs a workspace's whole suite when its settings or its tests' setup changed", () => {
    for (const path of [
      'apps/web/vitest.config.mts',
      'apps/web/package.json',
      'apps/web/test/setup.ts',
      'apps/web/tsconfig.json',
    ]) {
      const s = steps(plan([path]));
      assert.equal(s['Unit tests: apps/web (all, its settings changed)'], 'npm exec -w apps/web -- vitest run', path);
    }
    const s = steps(plan(['apps/extension/vite.config.ts', 'apps/extension/tests/setup.ts']));
    assert.equal(
      s['Unit tests: apps/extension (all, its settings changed)'],
      'npm exec -w apps/extension -- vitest run',
    );
    // A test's own file is only related to itself.
    assert.ok(!WORKSPACE_CONFIG.test('tests/setup-helpers.ts'));
    assert.ok(!WORKSPACE_CONFIG.test('src/package.json'));
  });

  it('formats, lints and type-checks everything when their settings changed', () => {
    const s = steps(plan(['.prettierrc.json', 'eslint.config.mjs', 'tsconfig.base.json']));
    assert.equal(s.Formatting, 'npm run --silent format:check');
    assert.equal(s['Lint and code documentation'], 'npm run --silent lint');
    assert.equal(
      s.Types,
      'npm run --silent typecheck -w apps/extension -w apps/web -w packages/bridge -w packages/db -w packages/fluent-theme',
    );
  });

  it('runs the full suite when the dependencies or root scripts changed', () => {
    assert.deepEqual(plan(['package-lock.json']), { full: 'package-lock.json changed' });
    assert.deepEqual(plan(['apps/web/src/a.ts', 'package.json']), { full: 'package.json changed' });
  });

  it('runs the full suite when there is nothing to compare with', () => {
    assert.deepEqual(planChanged({ base: null, reason: 'no merge base with origin/main' }, WORKSPACES), {
      full: 'no merge base with origin/main',
    });
  });

  it('leaves out of tests the files no test can import, and keeps the repository-wide checks for them', () => {
    const s = steps(plan(['apps/web/README.md', 'apps/web/public/robots.txt']));
    assert.equal(s['Unit tests: apps/web'], 'skipped: no file its tests can import changed');
    assert.equal(s.Types, 'npm run --silent typecheck -w apps/web');
    assert.equal(s['Lint and code documentation'], 'skipped: no changed script');
  });
});

describe("the website's build and its bundle check (#656)", () => {
  const WEBSITE = ['Website build', 'No server secret in the browser bundle'];
  /** The plan's website steps, each as `{ label, command, env }` or `{ label, skipped }`. */
  const websiteSteps = (result) => result.steps.filter(({ label }) => WEBSITE.includes(label));

  it('skips both, and says why, when nothing the website is built from changed', () => {
    for (const paths of [
      ['docs/ROADMAP.md'],
      ['apps/extension/src/engine/runner.ts'],
      ['tooling/verify.mjs', '.github/workflows/ci.yml'],
      ['supabase/migrations/20261211000000_a.sql'],
      ['apps/website/x.ts', 'packages.md'],
    ])
      assert.deepEqual(
        websiteSteps(plan(paths)),
        WEBSITE.map((label) => ({ label, skipped: 'nothing the website is built from changed' })),
        paths.join(', '),
      );
  });

  it("builds the website, then checks its bundle, with CI's placeholders, when a package changed", () => {
    const result = plan(['packages/bridge/src/reach.ts']);
    assert.deepEqual(websiteSteps(result), WEBSITE_BUILD);
    const s = steps(result);
    assert.equal(s['Website build'], 'npm run --silent build -w @xomoni/web');
    assert.equal(s['No server secret in the browser bundle'], 'node tooling/check-browser-bundle.mjs');
    for (const step of websiteSteps(result)) assert.equal(step.env, WEB_BUILD_ENV);
    assert.deepEqual(Object.keys(WEB_BUILD_ENV).sort(), [
      'NEXT_PUBLIC_SITE_URL',
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
    ]);
    // Last, after the unit tests: the slowest steps run once everything quicker passed.
    assert.deepEqual(
      result.steps.slice(-2).map(({ label }) => label),
      WEBSITE,
    );
  });

  it('builds it for any change to the website, the base tsconfig, or the check itself, deleted files included', () => {
    for (const [present, deleted] of [
      [['apps/web/src/app/page.tsx'], []],
      [['apps/web/e2e/auth.spec.ts'], []],
      [['apps/web/README.md'], []],
      [[], ['apps/web/src/shared/ui/old.tsx']],
      [['packages/db/src/index.ts'], []],
      [['tsconfig.base.json'], []],
      [['tooling/check-browser-bundle.mjs'], []],
      [['tooling/browser-bundle-lib.mjs'], []],
    ])
      assert.deepEqual(websiteSteps(plan(present, deleted)), WEBSITE_BUILD, [...present, ...deleted].join(', '));
  });
});

describe("the extension's packaging (#656)", () => {
  const LABELS = EXTENSION_PACKAGING.map(({ label }) => label);
  /** The plan's extension steps after its remote-code check. */
  const packaging = (result) => result.steps.filter(({ label }) => LABELS.includes(label));

  it('runs the release and store build dry runs right after the remote-code check, when the extension changed', () => {
    const result = plan(['apps/extension/src/engine/runner.ts']);
    assert.deepEqual(packaging(result), EXTENSION_PACKAGING);
    const s = steps(result);
    assert.equal(s[LABELS[0]], 'npm run --silent release:dry-run');
    assert.equal(s[LABELS[1]], 'npm run --silent store:dry-run');
    const labels = result.steps.map(({ label }) => label);
    const check = labels.indexOf('No remote code (extension build)');
    assert.deepEqual(labels.slice(check + 1, check + 3), LABELS);
  });

  it('runs them, with the build they need, when the release scripts or the changelog changed', () => {
    for (const path of ['CHANGELOG.md', 'tooling/release.mjs', 'tooling/release-lib.mjs', 'tooling/readme-lib.mjs']) {
      const s = steps(plan([path]));
      assert.equal(s['No remote code (extension build)'], 'npm run --silent remote-code:check', path);
      assert.equal(s[LABELS[1]], 'npm run --silent store:dry-run', path);
    }
  });

  it('skips them when the extension did not change', () => {
    assert.deepEqual(
      packaging(plan(['apps/web/src/a.ts'])),
      LABELS.map((label) => ({ label, skipped: 'the extension did not change' })),
    );
  });

  it('are root scripts that package the default build, then put it back after the store build', () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    assert.equal(scripts['release:dry-run'], 'node tooling/release.mjs check && node tooling/release.mjs package');
    const store = scripts['store:dry-run'].split(' && ');
    assert.deepEqual(store, [
      'npm run --silent build:store -w @xomoni/extension',
      'node tooling/check-remote-code.mjs',
      'node tooling/release.mjs package-store',
      'npm run --silent build -w @xomoni/extension',
    ]);
  });
});

describe('the workspaces a change reaches', () => {
  it('adds the dependents of a changed package', () => {
    assert.deepEqual(affectedWorkspaces(['packages/fluent-theme/src/index.ts'], WORKSPACES), [
      'apps/extension',
      'apps/web',
      'packages/fluent-theme',
    ]);
    assert.deepEqual(affectedWorkspaces(['apps/web/x.ts'], WORKSPACES), ['apps/web']);
    assert.deepEqual(affectedWorkspaces(['docs/a.md', 'apps/website/x.ts'], WORKSPACES), []);
  });
});

describe("git's list of changes", () => {
  it('reads added, modified, deleted, renamed and copied files', () => {
    const text = [
      'A',
      'a.ts',
      'M',
      'b with space.ts',
      'D',
      'c.ts',
      'R100',
      'd.ts',
      'e.ts',
      'C075',
      'f.ts',
      'g.ts',
      'T',
      'h',
      '',
    ].join('\0');
    assert.deepEqual(parseNameStatus(text), [
      { status: 'A', path: 'a.ts' },
      { status: 'M', path: 'b with space.ts' },
      { status: 'D', path: 'c.ts' },
      { status: 'R', from: 'd.ts', path: 'e.ts' },
      { status: 'C', from: 'f.ts', path: 'g.ts' },
      { status: 'T', path: 'h' },
    ]);
    assert.deepEqual(parseNameStatus(''), []);
  });

  it('fails loudly on output it cannot read', () => {
    assert.throws(() => parseNameStatus('a.ts\0'), /unexpected status/);
    assert.throws(() => parseNameStatus('R100\0only-one.ts\0'), /without both paths/);
    assert.throws(() => parseNameStatus('M\0'), /without a path/);
  });

  it('counts a path deleted and added again as present, and untracked files as present', () => {
    const entries = parseNameStatus(['D', 'a.ts', 'R100', 'b.ts', 'a.ts', 'C100', 'c.ts', 'd.ts', ''].join('\0'));
    assert.deepEqual(changedFiles(entries, ['z.ts', 'd.ts']), { present: ['a.ts', 'd.ts', 'z.ts'], deleted: ['b.ts'] });
  });
});

describe('the changes in a real repository', () => {
  const roots = [];
  after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

  /** A git repository in a temporary folder, with a commit of these files on `main`; returns its runner and root. */
  function repo(files) {
    const root = mkdtempSync(join(tmpdir(), 'xomoni-verify-changed-'));
    roots.push(root);
    const git = (args) => {
      const { status, stdout, stderr } = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: withoutGitVars() });
      return { status, stdout, stderr };
    };
    const must = (...args) => assert.equal(git(args).status, 0, `git ${args.join(' ')}`);
    must('init', '-q', '-b', 'main');
    must('config', 'user.email', 'test@example.com');
    must('config', 'user.name', 'Test');
    must('config', 'commit.gpgsign', 'false');
    write(root, files);
    must('add', '-A');
    must('commit', '-q', '-m', 'base');
    return { root, git, must };
  }

  /** Writes path → text under `root`. */
  function write(root, files) {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
  }

  it('lists what a branch with no upstream changed since origin/main, the working tree included', () => {
    const { root, git, must } = repo({ 'apps/web/a.ts': 'a\n', 'apps/web/b.ts': 'b\n'.repeat(20), 'docs/c.md': 'c\n' });
    // origin/main without a remote: the ref is all the comparison needs.
    must('update-ref', 'refs/remotes/origin/main', 'HEAD');
    must('switch', '-q', '-c', 'feature');
    assert.notEqual(git(['rev-parse', '--abbrev-ref', '@{upstream}']).status, 0, 'the branch has no upstream');

    mkdirSync(join(root, 'packages/bridge'), { recursive: true });
    must('mv', 'apps/web/b.ts', 'packages/bridge/b.ts');
    must('rm', '-q', 'docs/c.md');
    must('commit', '-q', '-m', 'move and delete');
    // origin/main moves on: only the branch's own changes count, from the merge base.
    must('switch', '-q', 'main');
    write(root, { 'apps/extension/other.ts': 'x\n' });
    must('add', '-A');
    must('commit', '-q', '-m', 'elsewhere');
    must('update-ref', 'refs/remotes/origin/main', 'HEAD');
    must('switch', '-q', 'feature');
    write(root, { 'apps/web/a.ts': 'changed, not committed\n', 'tooling/new.mjs': 'untracked\n' });

    const changes = gitChanges(git);
    assert.match(changes.base, /^[0-9a-f]{40}$/);
    assert.deepEqual(changes.present, ['apps/web/a.ts', 'packages/bridge/b.ts', 'tooling/new.mjs']);
    assert.deepEqual(changes.deleted, ['apps/web/b.ts', 'docs/c.md']);
  });

  it('has no base, so the full suite runs, without origin/main', () => {
    const { git } = repo({ 'a.ts': 'a\n' });
    const changes = gitChanges(git);
    assert.deepEqual(changes, { base: null, reason: 'no merge base with origin/main' });
    assert.deepEqual(planChanged(changes, WORKSPACES), { full: 'no merge base with origin/main' });
  });

  it('compares with another branch when asked, as XOMONI_VERIFY_BASE does', () => {
    const { root, git, must } = repo({ 'a.ts': 'a\n' });
    must('switch', '-q', '-c', 'stack-base');
    write(root, { 'b.ts': 'b\n' });
    must('add', '-A');
    must('commit', '-q', '-m', 'the branch this one stacks on');
    must('switch', '-q', '-c', 'stacked');
    write(root, { 'c.ts': 'c\n' });
    must('add', '-A');
    must('commit', '-q', '-m', 'its own change');
    assert.equal(gitChanges(git).base, null);
    assert.deepEqual(gitChanges(git, 'stack-base').present, ['c.ts']);
    assert.deepEqual(gitChanges(git, 'main').present, ['b.ts', 'c.ts']);
  });

  it('finds nothing changed on origin/main itself', () => {
    const { git, must } = repo({ 'a.ts': 'a\n' });
    must('update-ref', 'refs/remotes/origin/main', 'HEAD');
    const changes = gitChanges(git);
    assert.deepEqual([changes.present, changes.deleted], [[], []]);
    assert.deepEqual(running(planChanged(changes, WORKSPACES)), ALWAYS);
  });

  it("keeps a test repository's git away from the repository a hook names in GIT_DIR", () => {
    const decoy = mkdtempSync(join(tmpdir(), 'xomoni-decoy-'));
    roots.push(decoy);
    assert.equal(
      spawnSync('git', ['init', '-q', '--bare', decoy], { encoding: 'utf8', env: withoutGitVars() }).status,
      0,
    );
    const before = readFileSync(join(decoy, 'config'), 'utf8');
    const saved = process.env.GIT_DIR;
    process.env.GIT_DIR = decoy;
    try {
      repo({ 'a.txt': 'a' });
    } finally {
      if (saved === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = saved;
    }
    assert.equal(readFileSync(join(decoy, 'config'), 'utf8'), before);
  });
});

describe('the tables match the repository', () => {
  it('names tooling tests that exist', () => {
    for (const test of Object.keys(TOOLING_WATCH)) assert.ok(existsSync(join(ROOT, test)), `${test} doesn't exist`);
  });

  it('is what the pre-push hook and npm run verify:changed run', () => {
    const hook = readFileSync(join(ROOT, '.githooks/pre-push'), 'utf8');
    assert.match(hook, /exec npm run --silent verify:changed\n$/);
    assert.match(hook, /"\$\{XOMONI_FULL_VERIFY:-\}" = 1/);
    const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    assert.equal(scripts['verify:changed'], 'node tooling/verify.mjs --changed');
    assert.equal(scripts.verify, 'node tooling/verify.mjs');
  });

  it("clears git's own variables in the hook before any check runs", () => {
    const hook = readFileSync(join(ROOT, '.githooks/pre-push'), 'utf8');
    const unset = hook.match(/^unset (.+)$/m);
    assert.ok(unset, 'the hook unsets no variables');
    for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE'])
      assert.ok(unset[1].split(' ').includes(name), `${name} stays set`);
    assert.ok(
      hook.indexOf(unset[0]) < hook.indexOf('exec npm'),
      'the variables are cleared only after the checks start',
    );
  });
});
