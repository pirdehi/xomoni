// The brand seed tool (#539, ADR-0051): reads a seed directory (instruments/<key>.json,
// kb/<slug>.md, prompts/<key>.md, and since #619 rater-forms/<key>.json, the form raters answer), checks every file
// with the brand module's own schemas, and prints the SQL that
// upserts it, or applies that SQL with psql. The checks and the SQL are the website's TypeScript
// (apps/web/src/modules/brand/infrastructure/seed.ts), bundled here with esbuild, so the tool and the module can't
// disagree. tooling/brand-seed.mjs is the command; tooling/brand-seed.test.mjs tests both.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The module whose checks and SQL the tool runs. */
export const SEED_MODULE = join(ROOT, 'apps/web/src/modules/brand/infrastructure/seed.ts');

/** The folders of a seed directory. Files elsewhere in it (a README, say) are not part of the seed. */
export const SEED_FOLDERS = ['instruments', 'kb', 'prompts', 'rater-forms'];

/** The environment variable that may hold the database's URL instead of `--db-url`, which shows in a process list. */
export const DB_URL_ENV = 'BRAND_SEED_DB_URL';

/** How to run the tool. */
export const USAGE = `Usage: node tooling/brand-seed.mjs <seed-dir> [--partial] [--db-url <postgres-url>]

Checks the seed directory (instruments/<key>.json, kb/<slug>.md, prompts/<key>.md, rater-forms/<key>.json) and
prints the SQL that upserts it. With --db-url, or ${DB_URL_ENV} set, applies that SQL with psql instead. --partial
lets the seed leave out tests, prompts or notes.`;

let seedModule;

/** The brand module's seed functions (`readSeed`, `seedSql`), bundled from TypeScript once per process. */
export async function loadSeedModule() {
  if (!seedModule) {
    const result = await build({
      entryPoints: [SEED_MODULE],
      bundle: true,
      // The seed's code is pure; the browser builds of its packages (zod, yaml) are ES modules that need nothing of
      // Node, so the bundle can be imported from memory.
      platform: 'browser',
      format: 'esm',
      target: 'es2022',
      write: false,
      logLevel: 'silent',
      absWorkingDir: ROOT,
    });
    const code = result.outputFiles[0].text;
    seedModule = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  }
  return seedModule;
}

/** Every file under `dir`, as paths from `base` with `/`, leaving out hidden files and folders. */
function walk(base, dir, out) {
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(base, full, out);
    else out.push(relative(base, full).split(sep).join('/'));
  }
  return out;
}

/**
 * The seed's files under `dir`: everything in its folders, as `{ path, text }`. Throws when `dir` holds none of them,
 * which is a wrong directory rather than an empty seed.
 */
export function collectSeedFiles(dir) {
  const folders = SEED_FOLDERS.filter((folder) => existsSync(join(dir, folder)));
  if (!folders.length) throw new Error(`${dir} has no ${SEED_FOLDERS.join(', ')} folder: is it a seed directory?`);
  return folders
    .flatMap((folder) => walk(dir, join(dir, folder), []))
    .map((path) => ({ path, text: readFileSync(join(dir, path), 'utf8') }));
}

/** The command line as options, or `{ error }` for one the tool doesn't take. */
export function parseArgs(argv) {
  const options = { dir: null, partial: false, dbUrl: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--partial') options.partial = true;
    else if (arg === '--db-url') {
      const value = argv[++i];
      if (!value) return { error: '--db-url needs the database URL.' };
      options.dbUrl = value;
    } else if (arg.startsWith('--db-url=')) options.dbUrl = arg.slice('--db-url='.length);
    else if (arg.startsWith('-')) return { error: `Unknown option ${arg}.` };
    else if (options.dir) return { error: 'Give one seed directory.' };
    else options.dir = arg;
  }
  if (!options.help && !options.dir) return { error: 'Give the seed directory.' };
  return options;
}

/**
 * Runs the tool: checks the seed, then prints its SQL to `io.stdout`, or applies it with psql when a database URL is
 * given. Returns the exit status: 0 done, 1 the seed has problems or psql failed, 2 the command line or the directory
 * is wrong, or psql can't be run.
 */
export async function run(argv, io = { stdout: process.stdout, stderr: process.stderr, env: process.env }) {
  const options = parseArgs(argv);
  if (options.error) {
    io.stderr.write(`${options.error}\n\n${USAGE}\n`);
    return 2;
  }
  if (options.help) {
    io.stdout.write(`${USAGE}\n`);
    return 0;
  }
  let files;
  try {
    files = collectSeedFiles(resolve(options.dir));
  } catch (error) {
    io.stderr.write(`${error.message}\n`);
    return 2;
  }
  const { readSeed, seedSql } = await loadSeedModule();
  const result = readSeed(files, { partial: options.partial });
  if (!result.ok) {
    io.stderr.write(`The seed has ${result.problems.length} problem(s):\n`);
    for (const problem of result.problems) io.stderr.write(`  - ${problem}\n`);
    return 1;
  }
  const sql = seedSql(result.seed);
  const dbUrl = options.dbUrl ?? io.env[DB_URL_ENV] ?? null;
  if (!dbUrl) {
    io.stdout.write(sql);
    return 0;
  }
  const psql = spawnSync('psql', [dbUrl, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'], {
    input: sql,
    encoding: 'utf8',
    env: io.env,
  });
  if (psql.error) {
    io.stderr.write(
      `Can't run psql (${psql.error.message}). Install the PostgreSQL client, or print the SQL instead.\n`,
    );
    return 2;
  }
  if (psql.status !== 0) {
    io.stderr.write(`psql failed, and nothing was written:\n${psql.stderr}`);
    return 1;
  }
  const { instruments, kb, prompts, raterForms } = result.seed;
  io.stdout.write(
    `Seeded ${instruments.length} instruments, ${kb.length} knowledge-base notes, ${prompts.length} prompts and ` +
      `${raterForms.length} rater forms.\n`,
  );
  return 0;
}
