// Which browser tests a CI run must run (#563, #664, ADR-0055, ADR-0068): the rules the `changes` job of
// .github/workflows/ci.yml follows. Publish first, test after (ADR-0068): a pull request runs no browser test unless it
// carries the `e2e` label, and then only the spec files its changes can affect (tooling/e2e-affected-lib.mjs's graph),
// in Chromium, in as many parts as their recorded time needs; a push to main runs the spec files the merged commits can
// affect, in Chromium and Edge; the nightly run and the release (and a merge queue) run every file, in both browsers,
// in each suite's `SHARDS`. What the graph can't place runs its suite whole. Kept apart from the command line in tooling/ci-changes.mjs, with no I/O, so tooling/ci-changes.test.mjs can
// test it.
import { affected } from './e2e-affected-lib.mjs';
import { balance, median } from './e2e-shards-lib.mjs';

/** The two browser-test suites: `apps/web/playwright.config.ts` and `apps/web/playwright.extension.config.ts`. */
export const SUITES = ['website', 'extension'];

/**
 * How many runners each suite is split over when it runs whole, and the most a pull request's parts may take; each
 * part's files are chosen by `balance` (tooling/e2e-shards-lib.mjs), by duration (#657), not by Playwright's
 * `--shard`. The website's thirteen, of `WEBSITE_WORKERS` workers each (#651), put a part's "Browser tests" step near
 * five minutes (about 63 minutes of tests at three workers, measured in run 48748629340), and with the extension's
 * three fill a pull request's sixteen runners at once. Before: five since #563, six since the five tests' pages and
 * other people's view (#617, #619), eight since their results and consents (#621, #622), on one worker. The
 * extension's three run four workers each (`WORKERS`).
 */
export const SHARDS = { website: 13, extension: 3 };

/**
 * How many workers run the website's browser tests on each CI part (#651): the one number for both
 * `apps/web/playwright.config.ts` (through `apps/web/e2e/support/parallel.ts`, whenever `CI` is set) and the shards'
 * balance (`tooling/e2e-shard.mjs`), which weighs a test that runs alone by the workers it keeps idle. Four-core runners
 * run the site, Supabase and the browsers; `XOMONI_E2E_WORKERS` overrides it for one run.
 */
export const WEBSITE_WORKERS = 3;

/**
 * How many Playwright workers one CI part of each suite runs at once: `WEBSITE_WORKERS`, and the four of
 * `apps/web/playwright.extension.config.ts` on CI. A pull request's number of parts divides the selected files' time
 * by it (`partCount`), and the parts' balance weighs a test that runs alone by it; a test holds it equal to the configs.
 */
export const WORKERS = { website: WEBSITE_WORKERS, extension: 4 };

/** About how long, in seconds of the clock, each part of a pull request should test: 4 to 5 minutes (#664). */
export const PART_SECONDS = 270;

/** A pull request: no browser test, unless it carries `E2E_LABEL`; then the files it can affect, in Chromium. */
export const PULL_REQUEST = 'pull_request';

/**
 * A push to main after a merge, as tooling/ci-changes.mjs names it (GitHub calls it `push`, as it does a release's tag):
 * the files the merged commits can affect, in Chromium and Edge (ADR-0068). Every other event runs everything.
 */
export const MAIN = 'main';

/** The label that asks a pull request to run, before the merge, the browser tests its change can affect (ADR-0068). */
export const E2E_LABEL = 'e2e';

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
 * The suites a change to `path` runs whole when the graph can't place it, as a list of {@link SUITES}: none for
 * documentation, the extension's for its code and its specs, the website's for the rest of `apps/web/`, and both for
 * anything else, such as `packages/`, `supabase/`, the lockfile, the root's configs, `.github/` and `tooling/`, or a
 * path no rule names.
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
 * The options `balance` (tooling/e2e-shards-lib.mjs) takes for `suite`: its `WORKERS`, and the seconds of its tests
 * that run alone (`<suite>-alone` in tooling/e2e-durations.json, #651), which hold every worker.
 */
export function balanceOptions(suite, durations) {
  return { alone: durations[`${suite}-alone`] ?? {}, workers: WORKERS[suite] };
}

/**
 * The seconds of work `files` of `suite` took in CI, from `durations` (tooling/e2e-durations.json): each unrecorded
 * file counted as the median, and a test that runs alone once for each worker it keeps idle, as `balance` counts them.
 * Divided by the suite's `WORKERS`, about how long they take on one part.
 */
export function secondsOf(suite, files, durations) {
  const own = durations[suite] ?? {};
  const { alone, workers } = balanceOptions(suite, durations);
  const fallback = median(own);
  const positive = (value) => Number.isFinite(value) && value > 0;
  return files.reduce((sum, file) => {
    const extra = positive(alone[file]) ? alone[file] * (workers - 1) : 0;
    return sum + (positive(own[file]) ? own[file] : fallback) + extra;
  }, 0);
}

/**
 * How many parts a pull request runs `seconds` of a suite's tests in: enough for each to take about `PART_SECONDS`
 * with the suite's `WORKERS`, at least one and at most the suite's `SHARDS`.
 */
export function partCount(suite, seconds) {
  const wanted = Math.ceil(seconds / (WORKERS[suite] * PART_SECONDS));
  return Math.min(SHARDS[suite], Math.max(1, wanted));
}

/**
 * What a run must test. `event` is GitHub's event name (a workflow called by the release or the nightly sees its
 * caller's: `push`, `schedule`, `workflow_dispatch`), or `MAIN` for a push to main. `files` are the paths a pull
 * request changes since its base, or the merged commits change on main, or null when they couldn't be read. `context`
 * holds `specs`, each suite's spec files (relative to its folder), `durations` (tooling/e2e-durations.json) and `graph`
 * (tooling/e2e-affected-lib.mjs's `buildGraph`). `optIn` is whether a pull request carries `E2E_LABEL`. Returns, per
 * browser, the suites to run, each `{ suite, files, parts, whole, why }` (`why` a Map of each selected file to its
 * reason, or the reason the suite runs whole); `site`, whether the change reaches the website, so that its build and
 * the check of its browser bundle run (#421) even when no browser test does; and why, in a sentence.
 */
export function plan(event, files, { specs, durations, graph }, { optIn = false } = {}) {
  const all = (suite, why) => ({ suite, files: [...specs[suite]], whole: true, why });
  const reaches = (runs) => runs.some((run) => run.suite === 'website');
  if (event !== PULL_REQUEST && event !== MAIN) {
    const runs = SUITES.map((suite) => ({
      ...all(suite, `A ${event} run tests everything.`),
      parts: Math.min(SHARDS[suite], specs[suite].length),
    }));
    return { chromium: runs, edge: runs, site: true, reason: `A ${event} run tests everything, in Chromium and Edge.` };
  }
  const sized = (run) => ({
    ...run,
    parts: Math.min(run.files.length, partCount(run.suite, secondsOf(run.suite, run.files, durations))),
  });
  const what = event === MAIN ? 'The merged commits' : "The pull request's changed files";
  let runs;
  let code = [];
  if (files === null) runs = SUITES.map((suite) => sized(all(suite, `${what} couldn't be read.`)));
  else {
    code = files.filter((path) => !isDocumentation(path));
    const found = affected(graph, code, suitesFor);
    runs = [];
    for (const suite of SUITES) {
      const { whole, specs: selected } = found[suite];
      if (whole) runs.push(sized(all(suite, whole)));
      else {
        const chosen = specs[suite].filter((file) => selected.has(file));
        if (chosen.length) runs.push(sized({ suite, files: chosen, whole: false, why: selected }));
      }
    }
  }
  if (event === MAIN)
    return { chromium: runs, edge: runs, site: reaches(runs), reason: mainReason(files, code, runs, specs) };
  if (!optIn) return { chromium: [], edge: [], site: reaches(runs), reason: notRunReason(files, code, runs, specs) };
  return {
    chromium: runs,
    edge: [],
    site: reaches(runs),
    reason: files === null ? `${what} couldn't be read. Both suites run.` : pullRequestReason(files, code, runs, specs),
  };
}

/** The runs as words: "the whole website suite and 3 of the extension's 30 spec files". */
const described = (runs, specs) =>
  runs
    .map(({ suite, files: chosen, whole }) =>
      whole
        ? `the whole ${suite} suite`
        : `${String(chosen.length)} of the ${suite}'s ${String(specs[suite].length)} spec files`,
    )
    .join(' and ');

/** Whether `runs` leave out some of the suites' files. */
const cut = (runs) => runs.some((run) => !run.whole) || runs.length < SUITES.length;

/** Why nothing runs: only documentation, or nothing a browser test reaches. */
function nothingReason(subject, files, code) {
  return files.length > 0 && code.length === 0
    ? `${subject} changes only documentation: no browser test runs.`
    : `${subject} changes nothing a browser test reaches: no browser test runs.`;
}

/** The sentence a pull request with the `e2e` label gives, for the `e2e` gate and the summary. */
function pullRequestReason(files, code, runs, specs) {
  if (runs.length === 0) return nothingReason('This pull request', files, code);
  return `This pull request runs ${described(runs, specs)} in Chromium${cut(runs) ? '; the rest run on main after the merge' : ''}.`;
}

/** The sentence a pull request without the label gives: none runs before the merge, and what would with the label. */
function notRunReason(files, code, runs, specs) {
  const after = `Browser tests run on main after the merge (ADR-0068): this pull request runs none.`;
  if (files === null || runs.length === 0) return after;
  return `${after} With the ${E2E_LABEL} label, set before a push, it would run ${described(runs, specs)} here.`;
}

/** The sentence a push to main gives. */
function mainReason(files, code, runs, specs) {
  if (files === null) return "The merged commits couldn't be read: both suites run whole, in Chromium and Edge.";
  if (runs.length === 0) return nothingReason('This merge', files, code);
  return `After the merge, main runs ${described(runs, specs)} in Chromium and Edge${cut(runs) ? '; every file runs every night' : ''}.`;
}

/**
 * The matrix rows for `runs` (from `plan`): one per part, `{ part, suite, shard, files }`, such as
 * `{ part: 'website-1', suite: 'website', shard: '1/2', files: 'a.spec.ts,b.spec.ts' }`, the website first. Each
 * part's files are `balance`d by `durations`; the e2e parts pass them to Playwright as `E2E_FILES`. Throws for a
 * suite to run that has no spec file.
 */
export function rows(runs, durations) {
  return SUITES.flatMap((suite) => {
    const run = runs.find((r) => r.suite === suite);
    if (!run) return [];
    // A part with no file would run every file (apps/web/e2e/support/part-files.ts refuses it): never plan one.
    if (run.files.length === 0) throw new Error(`The ${suite} suite is to run, but it has no spec file.`);
    return balance(run.files, durations[suite] ?? {}, run.parts, balanceOptions(suite, durations))
      .filter((part) => part.files.length > 0)
      .map((part, i, used) => ({
        part: `${suite}-${String(i + 1)}`,
        suite,
        shard: `${String(i + 1)}/${String(used.length)}`,
        files: part.files.join(','),
      }));
  });
}

/** Why a pull request runs nothing in Edge, as the `e2e-edge` gate says it. */
export const EDGE_ON_MAIN =
  'Edge runs on main after each merge (the files it can affect), every night and for a release (ADR-0055, ADR-0068); not on a pull request.';

/**
 * The `changes` job's outputs for `decided` (from `plan`), one `name=value` line each, as `$GITHUB_OUTPUT` takes
 * them: `parts` and `edge-parts`, the matrices as JSON (`[]` for none); `note` and `edge-note`, what each gate says;
 * and `site`, `true` when the change reaches the website (build-site then runs).
 */
export function outputs({ chromium, edge, site, reason }, durations) {
  return [
    `parts=${JSON.stringify(rows(chromium, durations))}`,
    `edge-parts=${JSON.stringify(rows(edge, durations))}`,
    `note=${reason}`,
    `edge-note=${edge.length ? reason : EDGE_ON_MAIN}`,
    `site=${String(Boolean(site))}`,
  ].join('\n');
}

/** Minutes, rounded, for the summary. */
const minutes = (seconds) => `${String(Math.max(1, Math.round(seconds / 60)))} min`;

/**
 * A Markdown summary of `decided` (from `plan`) for the job's page: why; which parts run in each browser; for a pull
 * request, each suite's selected files and why each runs (which changed file reached it), or why the suite runs whole,
 * and that the rest run on main after the merge.
 */
export function summary(decided, files, { specs, durations }, event = PULL_REQUEST) {
  const { chromium, edge, reason } = decided;
  const rest = event === MAIN ? 'every night' : 'on main after the merge, and every night';
  const list = (runs) =>
    rows(runs, durations)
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
  if (files) {
    for (const run of chromium) {
      const seconds = secondsOf(run.suite, run.files, durations) / WORKERS[run.suite];
      const total = specs[run.suite].length;
      lines.push(
        '',
        `#### The ${run.suite} suite: ${String(run.files.length)} of ${String(total)} spec files, in ${String(run.parts)} part${run.parts === 1 ? '' : 's'} of about ${minutes(seconds / run.parts)} of tests`,
        '',
      );
      if (run.whole) lines.push(`Every file runs: ${String(run.why)}.`);
      else {
        lines.push('| Spec file | Why it runs |', '| --- | --- |');
        for (const file of run.files) lines.push(`| \`${file}\` | ${String(run.why.get(file))} |`);
        lines.push('', `The other ${String(total - run.files.length)} run ${rest}.`);
      }
    }
    if (event !== PULL_REQUEST || chromium.length)
      for (const suite of SUITES)
        if (!chromium.some((run) => run.suite === suite))
          lines.push('', `The ${suite} suite doesn't run: nothing here reaches it. It runs ${rest}.`);
    lines.push('', `From ${String(files.length)} changed file${files.length === 1 ? '' : 's'}.`);
  }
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

/**
 * The commits before and after a push in GitHub's event file. Throws when either isn't a commit's full SHA, or the push
 * made the branch (`before` all zeros): then no range says what changed.
 */
export function pushCommits(event) {
  const sha = (value) =>
    typeof value === 'string' && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value) && !/^0+$/.test(value);
  if (!sha(event?.before) || !sha(event?.after))
    throw new Error('the event has no push with a before and an after commit');
  return { before: event.before, after: event.after };
}

/** A CI run's conclusions that mean its tests ran: a cancelled or skipped run tested nothing. */
const TESTED = new Set(['success', 'failure']);

/**
 * The commit main's previous CI run tested, from GitHub's list of CI's completed push runs on main
 * (`GET /repos/{owner}/{repo}/actions/workflows/ci.yml/runs`, newest first), or null: the newest run that tested
 * (succeeded or failed) a commit other than `after` that is an ancestor of it (`isAncestor(sha)`). A push to main runs
 * what the commits since then can affect (ADR-0068), so a merge whose own run was replaced while it waited, or was
 * cancelled, is tested by the next run.
 */
export function lastTested(runs, after, isAncestor) {
  for (const run of runs ?? []) {
    const sha = run?.head_sha;
    if (typeof sha !== 'string' || !/^[0-9a-f]{40}$/.test(sha) || sha === after) continue;
    if (!TESTED.has(run.conclusion)) continue;
    if (isAncestor(sha)) return sha;
  }
  return null;
}
