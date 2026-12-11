// Which browser tests a CI run must run (#563, ADR-0055): the rules the `changes` job of .github/workflows/ci.yml
// follows. A pull request runs the website's suite, the extension's, both or neither, from the files it changes, and no
// test in Edge; a push to main, the nightly run, the release (and a merge queue) run everything, in both browsers. When
// a file fits no rule, both suites run. Kept apart from the command line in tooling/ci-changes.mjs, with no I/O, so
// tooling/ci-changes.test.mjs can test it.

/** The two browser-test suites: `apps/web/playwright.config.ts` and `apps/web/playwright.extension.config.ts`. */
export const SUITES = ['website', 'extension'];

/**
 * How many runners each suite is split over; each runner's files are picked by `tooling/e2e-shard.mjs`, balanced by
 * duration (#657), not by Playwright's `--shard`. The website's run `WEBSITE_WORKERS` workers each (#651; one until
 * then, as a shard shares one Auth server and one inbox, #412). Thirteen since #651 put a shard's "Browser tests" step
 * near five minutes (about 63 minutes of tests at three workers, measured in run 48748629340), and with the
 * extension's three they fill a pull request's sixteen runners at once. Before: five since #563, six since the five
 * tests' pages and other people's view (#617, #619), eight since their results and consents (#621, #622). The
 * extension's run four workers each (`playwright.extension.config.ts`), so three shards do what five did with two.
 */
export const SHARDS = { website: 13, extension: 3 };

/**
 * How many workers run the website's browser tests on each CI part (#651): the one number for both
 * `apps/web/playwright.config.ts` (through `apps/web/e2e/support/parallel.ts`, whenever `CI` is set) and the shards'
 * balance (`tooling/e2e-shard.mjs`), which weighs a test that runs alone by the workers it keeps idle. Four-core runners
 * run the site, Supabase and the browsers; `XOMONI_E2E_WORKERS` overrides it for one run.
 */
export const WEBSITE_WORKERS = 3;

/** The only event whose run is cut down to what it changes. Every other one runs everything. */
export const PULL_REQUEST = 'pull_request';

/** Under `apps/web/`, the extension's own browser tests: they run only in the extension's suite. */
const EXTENSION_SPECS = 'apps/web/e2e/extension/';

/**
 * Under `apps/web/`, what both suites read: their configs, the helpers and fixtures the extension's specs import too,
 * and the package that pins Playwright.
 */
const SHARED_IN_WEB = [
  'apps/web/e2e/support/',
  'apps/web/e2e/fixtures/',
  'apps/web/playwright',
  'apps/web/package.json',
  'apps/web/tsconfig.json',
];

/**
 * Whether `path` is documentation no browser test reads: anything under `docs/`, and a Markdown file elsewhere, except
 * one under a `fixtures/` folder, which a test may read (the brand AI's prompts, `apps/web/test/fixtures/brand-seed`).
 */
export function isDocumentation(path) {
  if (path.startsWith('docs/')) return true;
  return path.endsWith('.md') && !/(^|\/)fixtures\//.test(path);
}

/**
 * The suites a change to `path` can affect, as a list of {@link SUITES}: none for documentation, the extension's for
 * its code and its specs, the website's for the rest of `apps/web/`, and both for anything else, such as `packages/`,
 * `supabase/`, the lockfile, the root's configs, `.github/` and `tooling/`, or a path no rule names.
 */
export function suitesFor(path) {
  if (isDocumentation(path)) return [];
  if (path.startsWith(EXTENSION_SPECS)) return ['extension'];
  if (SHARED_IN_WEB.some((prefix) => path.startsWith(prefix))) return [...SUITES];
  if (path.startsWith('apps/web/')) return ['website'];
  if (path.startsWith('apps/extension/')) return ['extension'];
  return [...SUITES];
}

/**
 * What a run must test. `event` is GitHub's event name (a workflow called by the release or the nightly sees its
 * caller's: `push`, `schedule`, `workflow_dispatch`). `files` are the paths a pull request changes since its base, or
 * null when they couldn't be read. Returns the suites to run in Chromium and in Edge, and why, in a sentence.
 */
export function plan(event, files) {
  if (event !== PULL_REQUEST)
    return {
      chromium: [...SUITES],
      edge: [...SUITES],
      reason: `A ${event} run tests everything, in Chromium and Edge.`,
    };
  if (files === null)
    return {
      chromium: [...SUITES],
      edge: [],
      reason: "The pull request's changed files couldn't be read, so both suites run.",
    };
  const needed = new Set(files.flatMap(suitesFor));
  const chromium = SUITES.filter((suite) => needed.has(suite));
  const why = {
    0: 'This pull request changes only documentation: no browser test runs.',
    1: `This pull request can affect only the ${chromium[0]}: its browser tests run.`,
    2: 'This pull request can affect both the website and the extension: both suites run.',
  };
  return { chromium, edge: [], reason: why[chromium.length] };
}

/**
 * The matrix rows for `suites`: one per shard, `{ part, suite, shard }`, such as
 * `{ part: 'website-1', suite: 'website', shard: '1/5' }`, the website's first.
 */
export function parts(suites) {
  return SUITES.filter((suite) => suites.includes(suite)).flatMap((suite) =>
    Array.from({ length: SHARDS[suite] }, (_, i) => ({
      part: `${suite}-${String(i + 1)}`,
      suite,
      shard: `${String(i + 1)}/${String(SHARDS[suite])}`,
    })),
  );
}

/** Why a pull request runs nothing in Edge, as the `e2e-edge` gate says it. */
export const EDGE_ON_MAIN =
  'Edge runs on every push to main after the merge, every night and for a release (ADR-0055); not on a pull request.';

/**
 * The `changes` job's outputs for `plan`, one `name=value` line each, as `$GITHUB_OUTPUT` takes them: `parts` and
 * `edge-parts`, the matrices as JSON (`[]` for none), and `note` and `edge-note`, what each gate says.
 */
export function outputs({ chromium, edge, reason }) {
  return [
    `parts=${JSON.stringify(parts(chromium))}`,
    `edge-parts=${JSON.stringify(parts(edge))}`,
    `note=${reason}`,
    `edge-note=${edge.length ? reason : EDGE_ON_MAIN}`,
  ].join('\n');
}

/** A Markdown summary of `plan` for the job's page: why, and which parts run in each browser. */
export function summary({ chromium, edge, reason }, files) {
  const list = (suites) =>
    parts(suites)
      .map(({ part }) => `\`${part}\``)
      .join(', ') || 'none';
  const lines = [
    '### Browser tests in this run',
    '',
    reason,
    '',
    `- Chromium (\`e2e\`): ${list(chromium)}`,
    `- Edge (\`e2e-edge\`): ${edge.length ? list(edge) : `none. ${EDGE_ON_MAIN}`}`,
  ];
  if (files) lines.push('', `From ${String(files.length)} changed file${files.length === 1 ? '' : 's'}.`);
  return `${lines.join('\n')}\n`;
}

/**
 * The base and head commits of the pull request in GitHub's event file, parsed. Throws when the event has none or
 * either isn't a commit's full SHA.
 */
export function pullRequestCommits(event) {
  const pr = event?.pull_request;
  const sha = (value) => typeof value === 'string' && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value);
  if (!sha(pr?.base?.sha) || !sha(pr?.head?.sha))
    throw new Error('the event has no pull request with a base.sha and a head.sha');
  return { base: pr.base.sha, head: pr.head.sha };
}
