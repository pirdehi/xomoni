// The full suite of `npm run verify`, and its groups (#662). tooling/verify.mjs runs it: all of it with no flag, one
// group with `--group <name>`. CI's `verify` runs each group in a job of its own, side by side, behind a gate job named
// `verify` (.github/workflows/ci.yml), so the groups together must be the whole suite, each step in exactly one group:
// every step carries its group here, and tooling/verify-suite.test.mjs and tooling/workflows.test.mjs hold the groups,
// the suite and CI's matrix to each other. Pure but for `readWorkspaces`, which reads the workspaces' package.json.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { EXTENSION_PACKAGING, WEBSITE_BUILD } from './verify-changed-lib.mjs';

/**
 * The groups, in the order CI lists them, each with what it holds. Their run times decide the split. On one runner each
 * (run 48746629636): lint 164 s, the website's unit tests 201 s, the extension's and the packages' 155 s, the rest
 * 156 s. None of the first three can be cut, and two of them in one part would take about 5 minutes, so four parts.
 */
export const GROUPS = Object.freeze({
  checks: 'formatting, types, the quick checks, tooling tests, the extension and its packaging, the website build',
  lint: 'lint and code documentation, type-aware, on every file',
  unit: "the extension's and the packages' unit tests, each with its coverage thresholds",
  'web-unit': "the website's unit and component tests, with its coverage thresholds",
});

/** The workspace whose unit tests are a group of their own, as the slowest step of the suite. */
export const WEB_WORKSPACE = 'apps/web';

/** `npm run --silent <name> [...args]`, the way verify runs each step. */
const npmRun = (name, ...args) => ['npm', 'run', '--silent', name, ...args];

/**
 * The workspaces under apps/ and packages/ of the repository at `root`, sorted by folder, each with its folder, name,
 * `@xomoni/…` dependencies and script names. Sorted, because the order of a folder's entries differs between systems.
 */
export function readWorkspaces(root) {
  return ['apps', 'packages'].flatMap((group) =>
    readdirSync(join(root, group))
      .filter((name) => existsSync(join(root, group, name, 'package.json')))
      .sort()
      .map((name) => {
        const pkg = JSON.parse(readFileSync(join(root, group, name, 'package.json'), 'utf8'));
        const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((dep) =>
          dep.startsWith('@xomoni/'),
        );
        return { dir: `${group}/${name}`, name: pkg.name, deps, scripts: Object.keys(pkg.scripts ?? {}) };
      }),
  );
}

/**
 * The unit tests with coverage, one step per workspace that has a `test` script: `npm run test -w <folder>`, the
 * workspace's own script, which carries its coverage thresholds, as the root's `npm test` runs it for every workspace.
 * The website's go to the `web-unit` group, the others to `unit`.
 */
export function unitSteps(workspaces) {
  return workspaces
    .filter(({ scripts }) => scripts.includes('test'))
    .map(({ dir }) =>
      Object.freeze({
        label: `Unit tests and coverage: ${dir}`,
        command: npmRun('test', '-w', dir),
        group: dir === WEB_WORKSPACE ? 'web-unit' : 'unit',
      }),
    );
}

/**
 * The full suite, in order, each step `{ label, command, group }` (and `env` on the website's): the checks, the
 * extension's build and packaging, the unit tests per workspace, then the website's production build and its bundle
 * check. A step that needs another's output (the packaging needs the extension's build, the bundle check the website's)
 * comes after it, in the same group.
 */
export function fullSuite(workspaces) {
  const inGroup = (group) => (step) => Object.freeze({ ...step, group });
  const script = (group, label, name) => inGroup(group)({ label, command: npmRun(name) });
  return Object.freeze([
    script('checks', 'Formatting', 'format:check'),
    script('lint', 'Lint and code documentation', 'lint'),
    script('checks', 'Types', 'typecheck'),
    script('checks', 'Architecture rules', 'arch'),
    script('checks', 'Documentation', 'docs:check'),
    script('checks', 'README from the feature registry', 'readme:check'),
    script('checks', 'Test presence', 'tests:check'),
    script('checks', 'User scenarios', 'scenarios:check'),
    script('checks', 'Sky material: no banned defaults', 'sky:check'),
    script('checks', 'Tooling tests', 'test:tooling'),
    script('checks', 'No remote code (extension build)', 'remote-code:check'),
    ...EXTENSION_PACKAGING.map(inGroup('checks')),
    ...unitSteps(workspaces),
    ...WEBSITE_BUILD.map(inGroup('checks')),
  ]);
}

/** The steps of `suite` in `group`, in the suite's order. Throws for a group that doesn't exist. */
export function stepsOf(suite, group) {
  if (!Object.hasOwn(GROUPS, group)) throw new Error(unknownGroup(group));
  return suite.filter((step) => step.group === group);
}

/** The message for a group that doesn't exist, listing those that do. */
const unknownGroup = (group) => `verify: no group "${group}"; the groups are ${Object.keys(GROUPS).join(', ')}.`;

/**
 * verify's arguments: `{ changed, group }`, `group` null for the full suite. `--changed` (the fast mode) and
 * `--group <name>` (or `--group=<name>`) can't go together: the fast mode makes its own plan. Throws, with what to do,
 * for an unknown argument or group, a `--group` without a name, or both modes at once, so a typo never runs a smaller
 * suite than asked.
 */
export function parseArgs(argv) {
  let changed = false;
  let group = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--changed') changed = true;
    else if (arg === '--group' || arg.startsWith('--group=')) {
      const name = arg === '--group' ? argv[++i] : arg.slice('--group='.length);
      if (!name || name.startsWith('--')) throw new Error('verify: --group needs a name: --group <name>.');
      if (group !== null) throw new Error('verify: one --group at a time.');
      if (!Object.hasOwn(GROUPS, name)) throw new Error(unknownGroup(name));
      group = name;
    } else throw new Error(`verify: unknown argument "${arg}"; use --changed, or --group <name>.`);
  }
  if (changed && group !== null) throw new Error('verify: --changed and --group go separately.');
  return { changed, group };
}
