// The fast mode of verify, `node tooling/verify.mjs --changed` (`npm run verify:changed`), which the pre-push hook runs:
// the checks a push can break, scoped to the files changed since the merge base with origin/main. The full suite stays
// `npm run verify` (tooling/verify-suite-lib.mjs), and CI's `verify` runs it on every pull request, in parallel parts.
// The steps both modes share past the npm scripts (the extension's packaging, the website's build) are defined here.
// tooling/verify.mjs runs the plan made here; tooling/verify-changed.test.mjs tests it. Pure but for `gitChanges`,
// which asks git through the runner it is given.
import { posix } from 'node:path';

/** The branch a push is compared with: its merge base with this ref decides what changed. */
export const BASE_REF = 'origin/main';

/**
 * Root files whose change can break anything: the dependencies and the root scripts. A push that touches one runs the
 * full suite, as `npm run verify` does.
 */
export const FULL_TRIGGERS = Object.freeze(['package.json', 'package-lock.json']);

/** Formatting settings: a change re-checks every file, not only the changed ones. */
export const FORMAT_CONFIG = Object.freeze(['.prettierrc.json', '.prettierignore']);

/** The lint settings: a change lints the whole repository. */
export const LINT_CONFIG = Object.freeze(['eslint.config.mjs']);

/** The TypeScript settings every workspace extends: a change type-checks them all. */
export const TYPES_CONFIG = Object.freeze(['tsconfig.base.json']);

/** Files ESLint reads. */
export const LINTABLE = /\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/;

/** Files a unit test can import, so `vitest related` can find the tests that do. */
export const TESTABLE = /\.(?:[cm]?js|jsx|[cm]?ts|tsx|json|css)$/;

/**
 * A workspace's own settings, from its folder: its package, TypeScript and Vite settings and the tests' setup file.
 * They change how every test runs, so a change runs the workspace's whole suite.
 */
export const WORKSPACE_CONFIG =
  /^(?:package\.json|tsconfig[\w.-]*\.json|vite(?:st)?\.config\.[cm]?[jt]s|tests?\/setup\.[jt]sx?)$/;

/**
 * The tooling tests that read the repository's own files, with the paths each reads (a folder ends in `/`). A change
 * under one of them runs that test file even when no tooling changed. A change under tooling/ or .github/ runs them all.
 */
export const TOOLING_WATCH = Object.freeze({
  'tooling/algorithm-digest.test.mjs': ['.prettierrc.json'],
  'tooling/brand-seed.test.mjs': ['apps/web/test/fixtures/brand-seed/', 'apps/web/test/fixtures/brand-seed-v2/'],
  'tooling/brand.test.mjs': [
    'apps/extension/dashboard.html',
    'apps/extension/public/',
    'apps/extension/scripts/icon.mjs',
    'apps/extension/src/',
    'apps/web/public/',
    'apps/web/src/',
    'docs/store/',
    'packages/fluent-theme/src/',
  ],
  'tooling/live-queriers.test.mjs': ['apps/extension/src/'],
  'tooling/pr-policy.test.mjs': ['apps/', 'docs/scenarios/', 'supabase/'],
  'tooling/readme.test.mjs': ['CHANGELOG.md', 'README.fa.md', 'README.md', 'docs/features.json'],
  'tooling/release.test.mjs': ['CHANGELOG.md', 'README.fa.md', 'README.md', 'docs/features.json'],
  'tooling/remote-code.test.mjs': ['apps/extension/public/manifest.json', 'apps/extension/src/', 'packages/'],
  // It also looks for a store key in every tracked file, so any change runs it.
  'tooling/store-api.test.mjs': [''],
  'tooling/technical-doc.test.mjs': ['apps/web/src/modules/admin/server/technical-doc-source.ts', 'docs/TECHNICAL.md'],
  'tooling/store-build.test.mjs': ['apps/extension/'],
  'tooling/store-listing.test.mjs': ['apps/extension/public/', 'docs/STORE-LISTING.md', 'docs/store/'],
  'tooling/vercel.test.mjs': ['apps/web/package.json', 'apps/web/tsconfig.json', 'apps/web/vercel.json'],
  // The workspaces' test scripts and coverage thresholds, and a package's tests run with a coverage drop.
  'tooling/verify-suite.test.mjs': [
    'apps/extension/package.json',
    'apps/extension/vite.config.ts',
    'apps/web/package.json',
    'apps/web/vitest.config.mts',
    'packages/',
  ],
  'tooling/workflows.test.mjs': ['docs/QUALITY-GATES.md', 'docs/RELEASING.md'],
});

/**
 * The remote-code check's and the release scripts' own files, and the changelog `release.mjs check` reads: a change runs
 * the extension's build steps even when the extension didn't change.
 */
const EXTENSION_TOOLING = [
  'tooling/check-remote-code.mjs',
  'tooling/remote-code-lib.mjs',
  'tooling/release.mjs',
  'tooling/release-lib.mjs',
  'tooling/readme-lib.mjs',
  'CHANGELOG.md',
];

/** The extension, whose build the remote-code check reads. */
const EXTENSION = 'apps/extension';

/**
 * What the website is built from, the paths `apps/web/vercel.json`'s ignoreCommand watches (a folder ends in `/`):
 * a change under one makes Vercel build the website. tooling/vercel.test.mjs keeps the two lists equal. The fast mode
 * no longer builds it for them (#672); CI's `build-site` does.
 */
export const WEB_BUILD_INPUTS = Object.freeze([
  'apps/web/',
  'packages/',
  'package.json',
  'package-lock.json',
  'tsconfig.base.json',
]);

/**
 * Why the fast mode skips the website's build and bundle check (#672): CI's `build-site` runs both for every pull
 * request, and the full mode (`npm run verify`, `XOMONI_FULL_VERIFY=1 git push`) runs them here.
 */
export const WEBSITE_BUILD_LEFT_TO_CI = 'left to CI (build-site); npm run verify builds it here';

/**
 * The environment of the website's build and bundle check, the public placeholders CI's `verify` parts set: a build only
 * needs them to exist and never calls Supabase. They override the caller's own values, and a local `apps/web/.env.local`
 * (process variables win over Next.js's env files), so the build is CI's.
 */
export const WEB_BUILD_ENV = Object.freeze({
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ci',
  NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
});

/** `npm run --silent <script>`, the way `npm run verify` runs each step. */
const npmRun = (script, ...args) => ['npm', 'run', '--silent', script, ...args];

/**
 * The extension's packaging, after the remote-code check has built it: the release dry run (versions agree, the zips
 * package) and the store build's (built, checked for remote code, packaged beside the zips, then the default build put
 * back in `apps/extension/dist`). A few seconds; CI's `verify` runs them in its `checks` part.
 */
export const EXTENSION_PACKAGING = Object.freeze([
  Object.freeze({ label: 'Release dry run (versions agree, the zip packages)', command: npmRun('release:dry-run') }),
  Object.freeze({ label: 'Store build dry run (no remote code, it packages)', command: npmRun('store:dry-run') }),
]);

/**
 * The website's production build (`next build`, which also type-checks the end-to-end tests) and the check that no
 * server secret reached its browser bundle (#421), each with {@link WEB_BUILD_ENV}. Each step is `{ label, command, env }`.
 */
export const WEBSITE_BUILD = Object.freeze([
  Object.freeze({ label: 'Website build', command: npmRun('build', '-w', '@xomoni/web'), env: WEB_BUILD_ENV }),
  Object.freeze({
    label: 'No server secret in the browser bundle',
    command: ['node', 'tooling/check-browser-bundle.mjs'],
    env: WEB_BUILD_ENV,
  }),
]);

/** Whether `path` is `prefix` itself or inside it (a prefix that ends in `/` is a folder; '' matches everything). */
const under = (path, prefix) => prefix === '' || path === prefix || (prefix.endsWith('/') && path.startsWith(prefix));

/**
 * The entries of `git diff --name-status -z`: `{ status, path }`, and `from` for a rename or copy (`R100`, `C75`).
 * Throws on output it can't read, so a change in git's format fails loudly instead of checking nothing.
 */
export function parseNameStatus(text) {
  const fields = text.split('\0');
  if (fields.at(-1) === '') fields.pop();
  const entries = [];
  for (let i = 0; i < fields.length;) {
    const status = fields[i++];
    if (!/^[ACDMRTUX]\d*$/.test(status)) throw new Error(`git diff: unexpected status "${status}"`);
    if (status.startsWith('R') || status.startsWith('C')) {
      const [from, path] = [fields[i++], fields[i++]];
      if (from === undefined || path === undefined) throw new Error(`git diff: ${status} without both paths`);
      entries.push({ status: status[0], from, path });
    } else {
      const path = fields[i++];
      if (path === undefined) throw new Error(`git diff: ${status} without a path`);
      entries.push({ status: status[0], path });
    }
  }
  return entries;
}

/**
 * The changed files as `{ present, deleted }`, each sorted and without repeats. A rename counts its new path as present
 * and its old one as deleted; a copy only its new path. `untracked` are files git doesn't track yet: they sit in the
 * working tree, which the checks read, so they count as present.
 */
export function changedFiles(entries, untracked = []) {
  const present = new Set(untracked);
  const deleted = new Set();
  for (const { status, path, from } of entries) {
    if (status === 'D') deleted.add(path);
    else present.add(path);
    if (status === 'R') deleted.add(from);
  }
  for (const path of present) deleted.delete(path);
  return { present: [...present].sort(), deleted: [...deleted].sort() };
}

/**
 * What changed since the merge base of HEAD and {@link BASE_REF}, the working tree included: `{ base, present, deleted }`,
 * or `{ base: null, reason }` when there is no such ref to compare with (a clone without `origin`, a fork's remote under
 * another name). A branch needs no upstream of its own. `git(args)` runs git and returns `{ status, stdout }`.
 */
export function gitChanges(git, ref = BASE_REF) {
  const merge = git(['merge-base', 'HEAD', ref]);
  if (merge.status !== 0) return { base: null, reason: `no merge base with ${ref}` };
  const base = merge.stdout.trim();
  const diff = git(['diff', '--name-status', '-z', '-M', base]);
  if (diff.status !== 0) throw new Error(`git diff ${base} failed`);
  const others = git(['ls-files', '--others', '--exclude-standard', '-z']);
  if (others.status !== 0) throw new Error('git ls-files failed');
  const untracked = others.stdout.split('\0').filter(Boolean);
  return { base, ...changedFiles(parseNameStatus(diff.stdout), untracked) };
}

/** The workspace folder `path` belongs to, or null for a file outside every workspace. */
export function workspaceOf(path, workspaces) {
  return workspaces.find(({ dir }) => path.startsWith(`${dir}/`))?.dir ?? null;
}

/**
 * The workspaces a change reaches: those it touches, and every workspace that depends on a touched one (the apps
 * import the packages by name). `workspaces` are `{ dir, name, deps }`, `deps` the `@xomoni/…` names it uses.
 */
export function affectedWorkspaces(paths, workspaces) {
  const touched = new Set(paths.map((path) => workspaceOf(path, workspaces)).filter(Boolean));
  const names = new Set(workspaces.filter(({ dir }) => touched.has(dir)).map(({ name }) => name));
  return workspaces
    .filter(({ dir, deps }) => touched.has(dir) || deps.some((dep) => names.has(dep)))
    .map(({ dir }) => dir);
}

/**
 * The plan for `verify --changed`: `{ full: reason }` when only the full suite will do, else `{ full: null, steps }`.
 * Each step is `{ label, command }`, `command` the program and its arguments, run from the repository's root (with
 * `env`, variables set for it alone, on the website's steps), or `{ label, skipped }` with the reason it doesn't run. `changes` is {@link gitChanges}'s result;
 * `workspaces` are `{ dir, name, deps, scripts }`, `scripts` the names in its package.json.
 */
export function planChanged(changes, workspaces) {
  if (changes.base === null) return { full: changes.reason };
  const { present, deleted } = changes;
  const all = [...present, ...deleted];
  const trigger = all.find((path) => FULL_TRIGGERS.includes(path));
  if (trigger) return { full: `${trigger} changed` };

  const touches = (list) => all.some((path) => list.includes(path));
  const steps = [];
  const step = (label, command, skipped) => steps.push(skipped ? { label, skipped } : { label, command });

  // Formatting and lint: the changed files, or everything when their settings changed.
  if (touches(FORMAT_CONFIG)) step('Formatting', npmRun('format:check'));
  else if (present.length === 0) step('Formatting', null, 'no changed file');
  else
    step('Formatting', [
      'npm',
      'exec',
      '--',
      'prettier',
      '--check',
      '--ignore-unknown',
      '--no-error-on-unmatched-pattern',
      ...present,
    ]);

  const lintable = present.filter((path) => LINTABLE.test(path));
  if (touches(LINT_CONFIG)) step('Lint and code documentation', npmRun('lint'));
  else if (lintable.length === 0) step('Lint and code documentation', null, 'no changed script');
  else
    step('Lint and code documentation', [
      'npm',
      'exec',
      '--',
      'eslint',
      '--max-warnings=0',
      '--no-warn-ignored',
      ...lintable,
    ]);

  // Types: the workspaces the change reaches, deleted files included (an import of one no longer resolves).
  const typed = workspaces.filter(({ scripts }) => scripts.includes('typecheck'));
  const reached = touches(TYPES_CONFIG) ? typed.map(({ dir }) => dir) : affectedWorkspaces(all, typed);
  if (reached.length === 0) step('Types', null, 'no workspace changed');
  else step('Types', npmRun('typecheck', ...reached.flatMap((dir) => ['-w', dir])));

  // The repository-wide checks are quick, so they always run.
  step('Architecture rules', npmRun('arch'));
  step('Documentation', npmRun('docs:check'));
  step('README from the feature registry', npmRun('readme:check'));
  step('Test presence', npmRun('tests:check'));
  step('User scenarios', npmRun('scenarios:check'));
  step('Sky material: no banned defaults', npmRun('sky:check'));

  // Tooling tests: all of them when the tooling or the workflows changed, else those that read a changed file.
  if (all.some((path) => under(path, 'tooling/') || under(path, '.github/')))
    step('Tooling tests', npmRun('test:tooling'));
  else {
    const watching = Object.keys(TOOLING_WATCH).filter((test) =>
      TOOLING_WATCH[test].some((prefix) => all.some((path) => under(path, prefix))),
    );
    if (watching.length === 0) step('Tooling tests', null, 'no tooling, workflow or file they read changed');
    else step('Tooling tests', ['node', '--test', ...watching]);
  }

  // The extension's build, read for remote code, then packaged: when the extension, a package it bundles, the checks,
  // the release scripts or the changelog changed.
  const extensionReached = affectedWorkspaces(all, workspaces).includes(EXTENSION);
  const extensionSteps = [
    { label: 'No remote code (extension build)', command: npmRun('remote-code:check') },
    ...EXTENSION_PACKAGING,
  ];
  if (extensionReached || touches(EXTENSION_TOOLING)) steps.push(...extensionSteps);
  else for (const { label } of extensionSteps) step(label, null, 'the extension did not change');

  // Unit tests, without coverage: per workspace, the tests that import a changed file (its own, or a package it uses);
  // the whole suite when the workspace's settings changed.
  for (const workspace of workspaces.filter(({ scripts }) => scripts.includes('test'))) {
    const label = `Unit tests: ${workspace.dir}`;
    const own = all.filter((path) => path.startsWith(`${workspace.dir}/`));
    if (own.some((path) => WORKSPACE_CONFIG.test(path.slice(workspace.dir.length + 1)))) {
      step(`${label} (all, its settings changed)`, ['npm', 'exec', '-w', workspace.dir, '--', 'vitest', 'run']);
      continue;
    }
    const sources = workspaces.filter(({ name }) => workspace.deps.includes(name)).map(({ dir }) => dir);
    const files = present.filter(
      (path) => TESTABLE.test(path) && [workspace.dir, ...sources].some((dir) => path.startsWith(`${dir}/`)),
    );
    if (files.length === 0) {
      step(label, null, 'no file its tests can import changed');
      continue;
    }
    const relative = files.map((path) => posix.relative(workspace.dir, path));
    step(`${label} (related)`, [
      'npm',
      'exec',
      '-w',
      workspace.dir,
      '--',
      'vitest',
      'related',
      '--run',
      '--passWithNoTests',
      ...relative,
    ]);
  }

  // The website's production build and its bundle check are left to CI (#672): `build-site` builds the site once for
  // every pull request and checks its bundle, so building it here only made each push wait ~7 minutes, one push at a
  // time behind the heavy-run lock. `XOMONI_FULL_VERIFY=1 git push` and `npm run verify` still build it.
  for (const { label } of WEBSITE_BUILD) step(label, null, WEBSITE_BUILD_LEFT_TO_CI);
  return { full: null, steps };
}
