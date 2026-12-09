// The seed: the brand AI's private content, from a seed directory into the database (#539, ADR-0051), and since #619
// the form raters answer (`rater-forms/perception-rater.json`, ADR-0061). `readSeed` checks every file against the
// domain's schemas and the seed as a whole; `seedSql` writes it as SQL that inserts each row, or updates it only where
// it changed, by its key or slug and version, so running it twice changes nothing. `tooling/brand-seed.mjs` reads the
// directory, prints the SQL or applies it with psql. The content never enters this repository: the tests use a
// synthetic seed (`test/fixtures/brand-seed/`). No I/O here.
import { parse as parseYaml } from 'yaml';
import {
  type AnyInstrument,
  INSTRUMENT_SCHEMA_V2,
  V2_ROW_KIND,
  isInstrumentV2,
  parseAnyInstrument,
} from '../domain/instrument-v2';
import { type RaterForm, checkRaterForm } from '../domain/rater-form';
import {
  BODY_LIMITS,
  type KbEntry,
  type Prompt,
  type Seed,
  kbFrontmatterSchema,
  promptFrontmatterSchema,
  seedProblems,
} from '../domain/seed';
import { issueLines, plainText } from '../domain/text';

/** One file of a seed directory: its path from the directory, with `/`, and its text. */
export interface SeedFile {
  readonly path: string;
  readonly text: string;
}

/** What reading a seed found: the seed, or every problem as `file: path: message`. */
export type SeedRead = { ok: true; seed: Seed } | { ok: false; problems: string[] };

/** A note's or a prompt's file split in two: its frontmatter (YAML) and its Markdown body. */
export interface FrontmatterFile {
  readonly frontmatter: string;
  readonly body: string;
}

/**
 * Splits a Markdown file into its YAML frontmatter, between a first line `---` and the next `---`, and its body, with
 * the blank lines around it trimmed. Null when the file doesn't start with a frontmatter.
 */
export function splitFrontmatter(text: string): FrontmatterFile | null {
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  if (lines[0]?.trimEnd() !== '---') return null;
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---');
  if (end === -1) return null;
  return {
    frontmatter: lines.slice(1, end).join('\n'),
    body: lines
      .slice(end + 1)
      .join('\n')
      .trim(),
  };
}

const SEED_PATH = /^(instruments|kb|prompts|rater-forms)\/([^/]+)\.(json|md)$/;
const EXTENSION = { instruments: 'json', kb: 'md', prompts: 'md', 'rater-forms': 'json' } as const;

/** Orders strings by their code units, the same on every computer (unlike `localeCompare`). */
function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Whether `text` holds a NUL character, as itself or as JSON's escape: Postgres can store neither. */
function holdsNul(text: string): boolean {
  return text.includes('\u0000') || text.includes('\\u0000');
}

/** The YAML of a frontmatter as plain data, or why it can't be read. */
function readYaml(text: string): { ok: true; data: unknown } | { ok: false; problem: string } {
  try {
    return { ok: true, data: parseYaml(text, { schema: 'core', uniqueKeys: true, prettyErrors: false }) };
  } catch (error) {
    return {
      ok: false,
      problem: `the frontmatter isn't YAML (${error instanceof Error ? error.message : String(error)})`,
    };
  }
}

/** A JSON file's value, or null after noting that it isn't JSON. */
function readJson(path: string, text: string, problems: string[]): { value: unknown } | null {
  try {
    return { value: JSON.parse(text) as unknown };
  } catch (error) {
    problems.push(`${path}: not JSON (${error instanceof Error ? error.message : String(error)}).`);
    return null;
  }
}

/** One instrument's file, checked with the contract it names (v2 with `"schema"`): its key the file's name. */
function readInstrument(path: string, name: string, text: string, problems: string[]): AnyInstrument | null {
  const json = readJson(path, text, problems);
  if (!json) return null;
  const result = parseAnyInstrument(json.value);
  if (!result.ok) {
    for (const problem of result.problems) problems.push(`${path}: ${problem}`);
    return null;
  }
  if (result.instrument.key !== name) {
    problems.push(`${path}: its key is "${result.instrument.key}"; name the file after its key.`);
    return null;
  }
  return result.instrument;
}

/** The rater form's file (#619), checked with its own shape (`rater-form.ts`): its key the file's name. */
function readRaterForm(path: string, name: string, text: string, problems: string[]): RaterForm | null {
  const json = readJson(path, text, problems);
  if (!json) return null;
  const result = checkRaterForm(json.value);
  if (!result.ok) {
    for (const problem of result.problems) problems.push(`${path}: ${problem}`);
    return null;
  }
  if (result.form.key !== name) {
    problems.push(`${path}: its key is "${result.form.key}"; name the file after its key.`);
    return null;
  }
  return result.form;
}

/** A Markdown file's frontmatter and body, or null after noting what is wrong. */
function readMarkdown(path: string, text: string, problems: string[]): { data: unknown; body: string } | null {
  const parts = splitFrontmatter(text);
  if (!parts) {
    problems.push(`${path}: no frontmatter; start the file with a line "---", the YAML, and another "---".`);
    return null;
  }
  const yaml = readYaml(parts.frontmatter);
  if (!yaml.ok) {
    problems.push(`${path}: ${yaml.problem}.`);
    return null;
  }
  return { data: yaml.data, body: parts.body };
}

/** The body's problems, prefixed with where they are. */
function bodyProblems(path: string, body: string, max: number): string[] {
  const result = plainText(max).safeParse(body);
  return result.success ? [] : issueLines(result.error).map((problem) => `${path}: body: ${problem}`);
}

/** One knowledge-base note's file, checked: its slug the file's name. */
function readNote(path: string, name: string, text: string, problems: string[]): KbEntry | null {
  const file = readMarkdown(path, text, problems);
  if (!file) return null;
  const result = kbFrontmatterSchema.safeParse(file.data);
  const found = [
    ...(result.success ? [] : issueLines(result.error).map((problem) => `${path}: ${problem}`)),
    ...bodyProblems(path, file.body, BODY_LIMITS.kb),
  ];
  if (result.success && result.data.slug !== name)
    found.push(`${path}: its slug is "${result.data.slug}"; name the file after its slug.`);
  problems.push(...found);
  if (!result.success || found.length) return null;
  const { slug, title, tags, sources, version } = result.data;
  return { slug, title, tags, sources, version, body: file.body };
}

/** One prompt's file, checked: its key the file's name. */
function readPrompt(path: string, name: string, text: string, problems: string[]): Prompt | null {
  const file = readMarkdown(path, text, problems);
  if (!file) return null;
  const result = promptFrontmatterSchema.safeParse(file.data);
  const found = [
    ...(result.success ? [] : issueLines(result.error).map((problem) => `${path}: ${problem}`)),
    ...bodyProblems(path, file.body, BODY_LIMITS.prompt),
  ];
  if (result.success && result.data.key !== name)
    found.push(`${path}: its key is "${result.data.key}"; name the file after its key.`);
  problems.push(...found);
  if (!result.success || found.length) return null;
  return { key: result.data.key, version: result.data.version, body: file.body };
}

/**
 * Reads a seed directory's files (`instruments/<key>.json`, `kb/<slug>.md`, `prompts/<key>.md`,
 * `rater-forms/<key>.json`) and checks each one,
 * then the seed as a whole (`seedProblems`; `partial` lets a seed leave things out). Every problem is reported, not
 * only the first, so one run lists all there is to fix.
 */
export function readSeed(files: readonly SeedFile[], options: { partial?: boolean } = {}): SeedRead {
  const problems: string[] = [];
  const instruments: AnyInstrument[] = [];
  const kb: KbEntry[] = [];
  const prompts: Prompt[] = [];
  const raterForms: RaterForm[] = [];
  for (const { path, text } of [...files].sort((a, b) => byText(a.path, b.path))) {
    const match = SEED_PATH.exec(path);
    const folder = match?.[1] as keyof typeof EXTENSION | undefined;
    if (!match || !folder || match[3] !== EXTENSION[folder]) {
      problems.push(
        `${path}: not a seed file; the seed holds instruments/*.json, kb/*.md, prompts/*.md and rater-forms/*.json.`,
      );
      continue;
    }
    if (holdsNul(text)) {
      problems.push(`${path}: holds a NUL character, which the database can't store.`);
      continue;
    }
    const name = match[2] ?? '';
    if (folder === 'instruments') {
      const instrument = readInstrument(path, name, text, problems);
      if (instrument) instruments.push(instrument);
    } else if (folder === 'kb') {
      const note = readNote(path, name, text, problems);
      if (note) kb.push(note);
    } else if (folder === 'rater-forms') {
      const form = readRaterForm(path, name, text, problems);
      if (form) raterForms.push(form);
    } else {
      const prompt = readPrompt(path, name, text, problems);
      if (prompt) prompts.push(prompt);
    }
  }
  const seed: Seed = { instruments, kb, prompts, raterForms };
  problems.push(...seedProblems(seed, options));
  return problems.length ? { ok: false, problems } : { ok: true, seed };
}

/** `text` as an SQL string literal, for `standard_conforming_strings = on` (Postgres's default). */
export function sqlString(text: string): string {
  if (text.includes('\u0000')) throw new Error('Postgres cannot store a NUL character.');
  return `'${text.replaceAll("'", "''")}'`;
}

/** A value as a `jsonb` literal. */
function sqlJson(value: unknown): string {
  return `${sqlString(JSON.stringify(value))}::jsonb`;
}

/** A list of strings as a `text[]` literal. */
function sqlTextArray(values: readonly string[]): string {
  return `array[${values.map(sqlString).join(', ')}]::text[]`;
}

/**
 * An instrument's upsert; the version seeded becomes the key's active one. A v2 test (#616) is stored with
 * `schema_version` 2 and the kind `parts`; one of the four first tests with `schema_version` 1 and its own kind.
 */
function instrumentSql(instrument: AnyInstrument): string {
  const key = sqlString(instrument.key);
  const v2 = isInstrumentV2(instrument);
  const schemaVersion = v2 ? INSTRUMENT_SCHEMA_V2 : 1;
  const kind = v2 ? V2_ROW_KIND : instrument.kind;
  return [
    `-- Instrument ${instrument.key}, version ${instrument.version}${v2 ? ', contract v2' : ''}`,
    `update public.brand_instruments set active = false where key = ${key} and version <> ${instrument.version} and active;`,
    'insert into public.brand_instruments as t (key, version, schema_version, kind, definition, active)',
    `values (${key}, ${instrument.version}, ${schemaVersion}, ${sqlString(kind)}, ${sqlJson(instrument)}, true)`,
    'on conflict (key, version) do update',
    '  set schema_version = excluded.schema_version, kind = excluded.kind, definition = excluded.definition,',
    '    active = excluded.active',
    '  where (t.schema_version, t.kind, t.definition, t.active)',
    '    is distinct from (excluded.schema_version, excluded.kind, excluded.definition, excluded.active);',
  ].join('\n');
}

/** A knowledge-base note's upsert. */
function noteSql(note: KbEntry): string {
  return [
    `-- Knowledge-base note ${note.slug}, version ${note.version}`,
    'insert into public.brand_kb_entries as t (slug, version, title, body, tags, sources)',
    `values (${sqlString(note.slug)}, ${note.version}, ${sqlString(note.title)}, ${sqlString(note.body)},`,
    `  ${sqlTextArray(note.tags)}, ${sqlJson(note.sources)})`,
    'on conflict (slug, version) do update',
    '  set title = excluded.title, body = excluded.body, tags = excluded.tags, sources = excluded.sources',
    '  where (t.title, t.body, t.tags, t.sources)',
    '    is distinct from (excluded.title, excluded.body, excluded.tags, excluded.sources);',
  ].join('\n');
}

/** A prompt's upsert; the version seeded becomes the key's active one. */
function promptSql(prompt: Prompt): string {
  const key = sqlString(prompt.key);
  return [
    `-- Prompt ${prompt.key}, version ${prompt.version}`,
    `update public.brand_prompts set active = false where key = ${key} and version <> ${prompt.version} and active;`,
    'insert into public.brand_prompts as t (key, version, body, active)',
    `values (${key}, ${prompt.version}, ${sqlString(prompt.body)}, true)`,
    'on conflict (key, version) do update set body = excluded.body, active = excluded.active',
    '  where (t.body, t.active) is distinct from (excluded.body, excluded.active);',
  ].join('\n');
}

/**
 * A rater form's upsert (#619); the version seeded becomes the key's active one, which new links are made for. A
 * version people were invited to is frozen (`brand_rater_form_frozen`): seeding it again unchanged changes nothing,
 * and seeding it changed fails the whole seed, so change the version instead.
 */
function raterFormSql(form: RaterForm): string {
  const key = sqlString(form.key);
  return [
    `-- Rater form ${form.key}, version ${form.version}`,
    `update public.brand_rater_forms set active = false where key = ${key} and version <> ${form.version} and active;`,
    'insert into public.brand_rater_forms as t (key, version, definition, active)',
    `values (${key}, ${form.version}, ${sqlJson(form)}, true)`,
    'on conflict (key, version) do update set definition = excluded.definition, active = excluded.active',
    '  where (t.definition, t.active) is distinct from (excluded.definition, excluded.active);',
  ].join('\n');
}

/**
 * The seed as one transaction of SQL upserts, in a stable order (instruments by key, notes by slug, prompts by key,
 * rater forms by key), so the same seed always gives the same SQL. Each row is inserted, or updated only where it
 * changed, by its key or slug and version; for an instrument, a prompt or a rater form, the version seeded becomes the
 * active one. A note's older versions stay: the readers take the newest.
 */
export function seedSql(seed: Seed): string {
  const byKey = <T extends { key: string }>(list: readonly T[]) => [...list].sort((a, b) => byText(a.key, b.key));
  const notes = [...seed.kb].sort((a, b) => byText(a.slug, b.slug));
  return [
    `-- Xomoni's brand seed (#539): ${seed.instruments.length} instruments, ${notes.length} knowledge-base notes, ` +
      `${seed.prompts.length} prompts and ${seed.raterForms.length} rater forms, from tooling/brand-seed.mjs.\n` +
      '-- Idempotent: each row is inserted, or updated only where it changed, by its key or slug and version.',
    'begin;',
    'set local standard_conforming_strings = on;',
    ...byKey(seed.instruments).map(instrumentSql),
    ...notes.map(noteSql),
    ...byKey(seed.prompts).map(promptSql),
    ...byKey(seed.raterForms).map(raterFormSql),
    'commit;',
    '',
  ].join('\n\n');
}
