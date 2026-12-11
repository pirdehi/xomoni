// Tests tooling/brand-seed.mjs and its library (#539, ADR-0051), run by `node --test 'tooling/*.test.mjs'` in
// `npm run verify`: the command line, which files of a seed directory are read, the SQL printed for the synthetic
// fixture seed, the problems of a broken seed, and applying the SQL through psql, played here by a fake on PATH so
// the tests need no database. The checks themselves are the brand module's, tested in
// apps/web/src/modules/brand/infrastructure/seed.test.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DB_URL_ENV, SEED_FOLDERS, USAGE, collectSeedFiles, parseArgs, run } from './brand-seed-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = join(ROOT, 'apps/web/test/fixtures/brand-seed');
const FIXTURE_V2 = join(ROOT, 'apps/web/test/fixtures/brand-seed-v2');
const RATER_FORM = join(ROOT, 'apps/web/test/fixtures/brand-rater-form.json');
const TEMP = mkdtempSync(join(tmpdir(), 'xomoni-brand-seed-test-'));
after(() => rmSync(TEMP, { recursive: true, force: true }));

let tempCount = 0;
/** A copy of the fixture seed in a folder of its own, to break. */
function fixtureCopy() {
  const dir = join(TEMP, `seed-${tempCount++}`);
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

/** A stream that keeps what is written to it. */
function sink() {
  const parts = [];
  return { write: (text) => parts.push(text) > 0, text: () => parts.join('') };
}

/** Runs the tool as the command would, with `env` as the environment, and keeps what it printed. */
async function runWith(argv, env = {}) {
  const stdout = sink();
  const stderr = sink();
  const code = await run(argv, { stdout, stderr, env });
  return { code, stdout: stdout.text(), stderr: stderr.text() };
}

/**
 * A folder holding a fake `psql` that writes its arguments and what it read to `record`, then exits with `status`,
 * printing `message` to stderr.
 */
function fakePsql(status = 0, message = '') {
  const bin = join(TEMP, `bin-${tempCount++}`);
  mkdirSync(bin);
  const record = join(bin, 'record.json');
  writeFileSync(
    join(bin, 'psql'),
    `#!${process.execPath}
const { readFileSync, writeFileSync } = require('node:fs');
writeFileSync(${JSON.stringify(record)}, JSON.stringify({ args: process.argv.slice(2), input: readFileSync(0, 'utf8') }));
process.stderr.write(${JSON.stringify(message)});
process.exit(${status});
`,
  );
  chmodSync(join(bin, 'psql'), 0o755);
  return { bin, read: () => JSON.parse(readFileSync(record, 'utf8')) };
}

describe('parseArgs', () => {
  it('takes a seed directory, --partial and the database URL in either form', () => {
    assert.deepEqual(parseArgs(['seed']), { dir: 'seed', partial: false, dbUrl: null, help: false });
    assert.deepEqual(parseArgs(['--partial', 'seed', '--db-url', 'postgres://x']), {
      dir: 'seed',
      partial: true,
      dbUrl: 'postgres://x',
      help: false,
    });
    assert.equal(parseArgs(['seed', '--db-url=postgres://y']).dbUrl, 'postgres://y');
    assert.equal(parseArgs(['--help']).help, true);
    assert.equal(parseArgs(['-h']).help, true);
  });

  it('refuses what it doesn’t take', () => {
    assert.deepEqual(parseArgs([]), { error: 'Give the seed directory.' });
    assert.deepEqual(parseArgs(['a', 'b']), { error: 'Give one seed directory.' });
    assert.deepEqual(parseArgs(['seed', '--force']), { error: 'Unknown option --force.' });
    assert.deepEqual(parseArgs(['seed', '--db-url']), { error: '--db-url needs the database URL.' });
  });
});

describe('collectSeedFiles', () => {
  it('reads the folders of the fixture seed, as paths with /', () => {
    const files = collectSeedFiles(FIXTURE);
    assert.deepEqual(SEED_FOLDERS, ['instruments', 'kb', 'prompts', 'rater-forms']);
    assert.equal(files.filter((file) => file.path.startsWith('instruments/')).length, 4);
    assert.equal(files.filter((file) => file.path.startsWith('kb/')).length, 3);
    assert.equal(files.filter((file) => file.path.startsWith('prompts/')).length, 27);
    assert.ok(files.every((file) => typeof file.text === 'string' && file.text.length > 0));
  });

  it('leaves out hidden files and anything outside its folders, but keeps a subfolder for the checks', () => {
    const dir = fixtureCopy();
    writeFileSync(join(dir, 'kb', '.DS_Store'), 'x');
    writeFileSync(join(dir, 'README.md'), 'Not part of the seed.');
    mkdirSync(join(dir, 'kb', 'drafts'));
    writeFileSync(join(dir, 'kb', 'drafts', 'idea.md'), 'x');
    const paths = collectSeedFiles(dir).map((file) => file.path);
    assert.ok(!paths.some((path) => path.includes('.DS_Store') || path === 'README.md'));
    assert.ok(paths.includes('kb/drafts/idea.md'));
  });

  it('refuses a directory that holds none of its folders', () => {
    assert.throws(() => collectSeedFiles(TEMP), /has no instruments, kb, prompts, rater-forms folder/);
  });

  it('reads a seed that holds only the raters’ form (#619)', () => {
    const dir = mkdtempSync(join(TEMP, 'raters-'));
    mkdirSync(join(dir, 'rater-forms'));
    cpSync(RATER_FORM, join(dir, 'rater-forms', 'perception-rater.json'));
    assert.deepEqual(
      collectSeedFiles(dir).map((file) => file.path),
      ['rater-forms/perception-rater.json'],
    );
  });
});

describe('run: printing the SQL', () => {
  it('prints the fixture seed as one transaction of upserts', async () => {
    const { code, stdout, stderr } = await runWith([FIXTURE]);
    assert.equal(code, 0);
    assert.equal(stderr, '');
    assert.match(
      stdout,
      /^-- Xomoni's brand seed \(#539\): 4 instruments, 3 knowledge-base notes, 27 prompts and 0 rater forms/,
    );
    assert.equal(stdout.match(/insert into public\.brand_instruments/g).length, 4);
    assert.equal(stdout.match(/insert into public\.brand_kb_entries/g).length, 3);
    assert.equal(stdout.match(/insert into public\.brand_prompts/g).length, 27);
    assert.match(stdout, /\nbegin;\n/);
    assert.match(stdout.trimEnd(), /commit;$/);
  });

  it('prints the same SQL every time', async () => {
    const first = await runWith([FIXTURE]);
    const second = await runWith([FIXTURE]);
    assert.equal(first.stdout, second.stdout);
  });

  it('prints the usage with --help', async () => {
    const { code, stdout } = await runWith(['--help']);
    assert.equal(code, 0);
    assert.equal(stdout, `${USAGE}\n`);
  });
});

describe('run: the five tests in contract v2 (#616)', () => {
  it('prints the synthetic v2 seed, a partial one, each test with schema_version 2 and the kind parts', async () => {
    assert.equal((await runWith([FIXTURE_V2])).code, 1);
    const { code, stdout, stderr } = await runWith([FIXTURE_V2, '--partial']);
    assert.equal(code, 0);
    assert.equal(stderr, '');
    assert.match(stdout, /: 5 instruments, 0 knowledge-base notes, 0 prompts and 0 rater forms/);
    for (const key of ['archetype-shadow', 'brand-perception', 'personality', 'strengths-career', 'values-why'])
      assert.match(stdout, new RegExp(`\\nvalues \\('${key}', 1, 2, 'parts', '\\{"schema":2,`));
  });

  it('seeds the four first tests and the five new ones together, as one whole seed', async () => {
    const dir = fixtureCopy();
    cpSync(join(FIXTURE_V2, 'instruments'), join(dir, 'instruments'), { recursive: true });
    const { code, stdout } = await runWith([dir]);
    assert.equal(code, 0);
    assert.match(stdout, /: 9 instruments, 3 knowledge-base notes, 27 prompts and 0 rater forms/);
    assert.match(stdout, /\nvalues \('values', 1, 1, 'likert', /);
  });

  it('names a broken v2 test’s problems by file and path, and prints no SQL', async () => {
    const dir = fixtureCopy();
    cpSync(join(FIXTURE_V2, 'instruments'), join(dir, 'instruments'), { recursive: true });
    const file = join(dir, 'instruments', 'values-why.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"minAge": 18', '"minAge": 16'));
    const { code, stdout, stderr } = await runWith([dir]);
    assert.equal(code, 1);
    assert.equal(stdout, '');
    assert.match(
      stderr,
      /- instruments\/values-why\.json: parts\.5\.minAge: A gated section is for people 18 or over: its minAge is 18\./,
    );
  });
});

describe('run: the raters’ form (#619)', () => {
  it('seeds it beside the whole seed, or alone as a partial seed, the version seeded the active one', async () => {
    const dir = fixtureCopy();
    mkdirSync(join(dir, 'rater-forms'));
    cpSync(RATER_FORM, join(dir, 'rater-forms', 'perception-rater.json'));
    const { code, stdout } = await runWith([dir]);
    assert.equal(code, 0);
    assert.match(stdout, /: 4 instruments, 3 knowledge-base notes, 27 prompts and 1 rater forms/);
    assert.match(
      stdout,
      /\nupdate public\.brand_rater_forms set active = false where key = 'perception-rater' and version <> 1/,
    );
    assert.match(stdout, /\nvalues \('perception-rater', 1, '\{"key":"perception-rater","version":1,/);
    const alone = join(TEMP, `raters-alone-${tempCount++}`);
    mkdirSync(join(alone, 'rater-forms'), { recursive: true });
    cpSync(RATER_FORM, join(alone, 'rater-forms', 'perception-rater.json'));
    assert.equal((await runWith([alone])).code, 1);
    assert.match((await runWith([alone, '--partial'])).stdout, /0 prompts and 1 rater forms/);
  });

  it('names a broken form’s problems by file and path, and prints no SQL', async () => {
    const dir = fixtureCopy();
    mkdirSync(join(dir, 'rater-forms'));
    const form = JSON.parse(readFileSync(RATER_FORM, 'utf8'));
    writeFileSync(join(dir, 'rater-forms', 'perception-rater.json'), JSON.stringify({ ...form, privacy: undefined }));
    const { code, stdout, stderr } = await runWith([dir]);
    assert.equal(code, 1);
    assert.equal(stdout, '');
    assert.match(stderr, /- rater-forms\/perception-rater\.json: privacy: /);
  });
});

describe('run: problems', () => {
  it('lists every problem of a broken seed, by file, and prints no SQL', async () => {
    const dir = fixtureCopy();
    writeFileSync(join(dir, 'instruments', 'values.json'), '{ "key": ');
    writeFileSync(join(dir, 'prompts', 'coach.md'), 'No frontmatter.');
    const { code, stdout, stderr } = await runWith([dir]);
    assert.equal(code, 1);
    assert.equal(stdout, '');
    assert.match(stderr, /^The seed has 4 problem\(s\):\n/);
    assert.match(stderr, /- instruments\/values\.json: not JSON/);
    assert.match(stderr, /- prompts\/coach\.md: no frontmatter/);
    assert.match(stderr, /- instruments\/values\.json: missing; the brand book has four tests\./);
    assert.match(stderr, /- prompts\/coach\.md: missing\./);
  });

  it('lets a partial seed leave things out', async () => {
    const dir = join(TEMP, `partial-${tempCount++}`);
    mkdirSync(join(dir, 'prompts'), { recursive: true });
    cpSync(join(FIXTURE, 'prompts', 'coach.md'), join(dir, 'prompts', 'coach.md'));
    assert.equal((await runWith([dir])).code, 1);
    const partial = await runWith([dir, '--partial']);
    assert.equal(partial.code, 0);
    assert.match(partial.stdout, /0 instruments, 0 knowledge-base notes, 1 prompts and 0 rater forms/);
  });

  it('stops with status 2 for a wrong command line or directory', async () => {
    const wrong = await runWith(['--nope']);
    assert.equal(wrong.code, 2);
    assert.match(wrong.stderr, /^Unknown option --nope\.\n\nUsage: /);
    const missing = await runWith([join(TEMP, 'no-such-seed')]);
    assert.equal(missing.code, 2);
    assert.match(missing.stderr, /is it a seed directory\?/);
  });
});

describe('run: applying the SQL with psql', () => {
  it('pipes the SQL to psql with the URL, stopping at the first error, and says what it seeded', async () => {
    const psql = fakePsql();
    const { code, stdout } = await runWith([FIXTURE, '--db-url', 'postgres://seed@localhost/db'], {
      PATH: `${psql.bin}${delimiter}${process.env.PATH}`,
    });
    assert.equal(code, 0);
    assert.equal(stdout, 'Seeded 4 instruments, 3 knowledge-base notes, 27 prompts and 0 rater forms.\n');
    const { args, input } = psql.read();
    assert.deepEqual(args, ['postgres://seed@localhost/db', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-']);
    assert.equal(input, (await runWith([FIXTURE])).stdout);
  });

  it(`takes the URL from ${DB_URL_ENV}, which a process list doesn’t show`, async () => {
    const psql = fakePsql();
    const { code } = await runWith([FIXTURE], {
      PATH: `${psql.bin}${delimiter}${process.env.PATH}`,
      [DB_URL_ENV]: 'postgres://from-env@localhost/db',
    });
    assert.equal(code, 0);
    assert.equal(psql.read().args[0], 'postgres://from-env@localhost/db');
  });

  it('reports psql’s failure, after which nothing was written', async () => {
    const psql = fakePsql(3, 'ERROR:  relation "public.brand_prompts" does not exist\n');
    const { code, stdout, stderr } = await runWith([FIXTURE, '--db-url', 'postgres://x'], {
      PATH: `${psql.bin}${delimiter}${process.env.PATH}`,
    });
    assert.equal(code, 1);
    assert.equal(stdout, '');
    assert.match(stderr, /^psql failed, and nothing was written:\nERROR: {2}relation "public\.brand_prompts"/);
  });

  it('says so when psql isn’t installed', async () => {
    const empty = join(TEMP, `empty-bin-${tempCount++}`);
    mkdirSync(empty);
    const { code, stderr } = await runWith([FIXTURE, '--db-url', 'postgres://x'], { PATH: empty });
    assert.equal(code, 2);
    assert.match(stderr, /^Can't run psql \(/);
  });
});

describe('the command', () => {
  it('runs the library and exits with its status', () => {
    const ok = spawnSync(process.execPath, [join(ROOT, 'tooling/brand-seed.mjs'), FIXTURE], { encoding: 'utf8' });
    assert.equal(ok.status, 0);
    assert.match(ok.stdout, /^-- Xomoni's brand seed/);
    const wrong = spawnSync(process.execPath, [join(ROOT, 'tooling/brand-seed.mjs')], { encoding: 'utf8' });
    assert.equal(wrong.status, 2);
    assert.match(wrong.stderr, /Give the seed directory\./);
  });
});
