// Whether a CI run needs the database checks (#665): the rule the `changes` job of .github/workflows/ci.yml follows
// for `database-checks`, whose gate `database` is the check branch protection requires. A pull request runs them only
// when it changes something they read; a push to main, the nightly run, a release and a merge queue always run them.
// Kept apart from the browser tests' rules (tooling/ci-changes-lib.mjs), with no I/O, so
// tooling/ci-database.test.mjs can test it; tooling/ci-changes.mjs writes its outputs beside theirs.

/**
 * What the database checks read: the migrations, tests and config (`supabase/`), the generated types they compare
 * (`packages/db/`), the workflow that pins the Supabase CLI, and what formats the regenerated types (Prettier's
 * version in the root package files, its config). A path is matched by its start, so a folder ends with `/`.
 */
export const DATABASE_PATHS = [
  'supabase/',
  'packages/db/',
  '.github/workflows/ci.yml',
  'package.json',
  'package-lock.json',
  '.prettierrc.json',
  '.prettierignore',
];

/** Whether a change to `path` can change what the database checks find: `path` is, or is under, a {@link DATABASE_PATHS} entry. */
export function touchesDatabase(path) {
  return DATABASE_PATHS.some((entry) => (entry.endsWith('/') ? path.startsWith(entry) : path === entry));
}

/**
 * Whether the run needs the database checks, and why, in a sentence. `event` is GitHub's event name (a workflow called
 * by the release or the nightly sees its caller's); `files` are the paths a pull request changes since its base, or null
 * when they couldn't be read, which runs the checks.
 */
export function databasePlan(event, files) {
  if (event !== 'pull_request') return { needed: true, reason: `A ${event} run checks the database.` };
  if (files === null)
    return { needed: true, reason: "The pull request's changed files couldn't be read, so the database is checked." };
  const touched = files.filter(touchesDatabase);
  if (touched.length)
    return {
      needed: true,
      reason: `This pull request changes ${touched.length === 1 ? touched[0] : `${String(touched.length)} files`} the database checks read: they run.`,
    };
  return {
    needed: false,
    reason:
      'This pull request changes nothing the database checks read (supabase/, packages/db/, the CI workflow, the root package files, Prettier): they run on main after the merge.',
  };
}

/**
 * The `changes` job's outputs for `plan`, one `name=value` line each, as `$GITHUB_OUTPUT` takes them: `database`,
 * `true` or `false`, and `database-note`, what the `database` gate says.
 */
export function databaseOutputs({ needed, reason }) {
  return [`database=${String(needed)}`, `database-note=${reason}`].join('\n');
}
