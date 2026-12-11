import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TEST_KEYS, isInstrumentV2 } from '../domain/instrument-v2';
import { PROMPT_KEYS } from '../domain/seed';
import { type SeedFile, readSeed, seedSql, splitFrontmatter, sqlString } from './seed';

const FIXTURE = join(import.meta.dirname, '../../../../test/fixtures/brand-seed');
const FIXTURE_V2 = join(import.meta.dirname, '../../../../test/fixtures/brand-seed-v2');
const RATER_FORM = join(import.meta.dirname, '../../../../test/fixtures/brand-rater-form.json');

/** The synthetic rater form (#619) as a seed file, `over` replacing its fields. */
function raterFormFile(over: Record<string, unknown> = {}, name = 'perception-rater'): SeedFile {
  const form = JSON.parse(readFileSync(RATER_FORM, 'utf8')) as Record<string, unknown>;
  return { path: `rater-forms/${name}.json`, text: JSON.stringify({ ...form, ...over }) };
}

/** The synthetic v2 seed's files (#616): the five tests, and nothing else. */
function v2Files(): SeedFile[] {
  return readdirSync(join(FIXTURE_V2, 'instruments')).map((name) => ({
    path: `instruments/${name}`,
    text: readFileSync(join(FIXTURE_V2, 'instruments', name), 'utf8'),
  }));
}

/** One of the v2 fixture's tests, as JSON to break. */
function v2Test(key: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(FIXTURE_V2, 'instruments', `${key}.json`), 'utf8')) as Record<string, unknown>;
}

/** The synthetic fixture seed's files, as the seed tool reads them. */
function fixtureFiles(): SeedFile[] {
  return ['instruments', 'kb', 'prompts'].flatMap((folder) =>
    readdirSync(join(FIXTURE, folder)).map((name) => ({
      path: `${folder}/${name}`,
      text: readFileSync(join(FIXTURE, folder, name), 'utf8'),
    })),
  );
}

/** The fixture's files with `path` replaced by `text` (or removed, for null). */
function withFile(path: string, text: string | null): SeedFile[] {
  const files = fixtureFiles().filter((file) => file.path !== path);
  return text === null ? files : [...files, { path, text }];
}

/** The problems reading `files` finds. */
function problemsOf(files: SeedFile[], partial = false): string[] {
  const result = readSeed(files, { partial });
  return result.ok ? [] : result.problems;
}

const NOTE = `---
slug: fixture-owl
title: The Fixture Owl archetype
tags: [layer:self, topic:archetypes]
sources: [{ cite: "Fixture, A. (2026).", url: "" }]
version: 1
---

Body.
`;

describe('splitFrontmatter', () => {
  it('splits the YAML from the body, trimming the blank lines around the body', () => {
    expect(splitFrontmatter('---\nkey: coach\nversion: 1\n---\n\nBe kind.\n\n')).toEqual({
      frontmatter: 'key: coach\nversion: 1',
      body: 'Be kind.',
    });
  });

  it('reads Windows line ends and a byte-order mark', () => {
    expect(splitFrontmatter('\uFEFF---\r\nkey: coach\r\n---\r\nBe kind.\r\n')).toEqual({
      frontmatter: 'key: coach',
      body: 'Be kind.',
    });
  });

  it('finds no frontmatter when the file doesn’t start with one, or never closes it', () => {
    expect(splitFrontmatter('key: coach\n---\nBody')).toBeNull();
    expect(splitFrontmatter('---\nkey: coach\nBody')).toBeNull();
    expect(splitFrontmatter('')).toBeNull();
  });
});

describe('readSeed: the synthetic fixture', () => {
  it('passes, with the four tests, its three notes and every prompt', () => {
    const result = readSeed(fixtureFiles());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.seed.instruments.map((i) => i.key).sort()).toEqual([
      'archetypes',
      'big-five',
      'professional',
      'values',
    ]);
    expect(result.seed.kb.map((note) => note.slug)).toEqual(['fixture-owl', 'fixture-positioning', 'fixture-voice']);
    expect(result.seed.prompts.map((p) => p.key).sort()).toEqual([...PROMPT_KEYS].sort());
  });

  it('reads both styles of YAML: flow lists and block lists', () => {
    const result = readSeed(fixtureFiles());
    if (!result.ok) throw new Error(result.problems.join('\n'));
    const voice = result.seed.kb.find((note) => note.slug === 'fixture-voice')!;
    expect(voice).toMatchObject({
      tags: ['layer:expression', 'topic:voice', 'section:voice'],
      sources: [{ cite: 'Fixture, B. (2026). Another made-up source.', url: 'https://example.com/fixture-voice' }],
      version: 2,
    });
    expect(voice.body).toMatch(/^A made-up note about voice/);
    const owl = result.seed.kb.find((note) => note.slug === 'fixture-owl')!;
    expect(owl.sources).toEqual([{ cite: 'Fixture, A. (2026). A made-up source for tests. Nowhere Press.', url: '' }]);
  });

  it('fills in an instrument’s defaults', () => {
    const result = readSeed(fixtureFiles());
    if (!result.ok) throw new Error(result.problems.join('\n'));
    const professional = result.seed.instruments.find((i) => i.key === 'professional')!;
    expect(
      !isInstrumentV2(professional) &&
        professional.kind === 'questionnaire' &&
        professional.items.map((item) => item.required),
    ).toEqual([true, false, true, false, true]);
  });
});

describe('readSeed: problems', () => {
  it('names a file that isn’t JSON, and each problem of an instrument', () => {
    expect(problemsOf(withFile('instruments/values.json', '{ "key": '))).toEqual([
      expect.stringMatching(/^instruments\/values\.json: not JSON \(/),
      'instruments/values.json: missing; the brand book has four tests.',
    ]);
    const values = JSON.parse(readFileSync(join(FIXTURE, 'instruments/values.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    const broken = JSON.stringify({ ...values, version: 0, scale: { min: 0, max: 4, labels: [] } });
    expect(problemsOf(withFile('instruments/values.json', broken)).slice(0, 2)).toEqual([
      expect.stringMatching(/^instruments\/values\.json: version: /),
      'instruments/values.json: scale.labels: One label for each point of the scale.',
    ]);
  });

  it('wants each file named after its key or slug', () => {
    const values = readFileSync(join(FIXTURE, 'instruments/values.json'), 'utf8');
    expect(
      problemsOf([...withFile('instruments/values.json', null), { path: 'instruments/valuez.json', text: values }]),
    ).toContain('instruments/valuez.json: its key is "values"; name the file after its key.');
    expect(problemsOf(withFile('kb/fixture-owl.md', null).concat({ path: 'kb/owl.md', text: NOTE }))).toEqual([
      'kb/owl.md: its slug is "fixture-owl"; name the file after its slug.',
    ]);
    const coach = '---\nkey: coach\nversion: 1\n---\nBe kind.\n';
    expect(problemsOf([...withFile('prompts/interview.md', coach)])).toEqual([
      'prompts/interview.md: its key is "coach"; name the file after its key.',
      'prompts/interview.md: missing.',
    ]);
  });

  it('names a Markdown file without a frontmatter, or whose frontmatter isn’t YAML', () => {
    expect(problemsOf(withFile('prompts/coach.md', 'Be kind.'))).toEqual([
      'prompts/coach.md: no frontmatter; start the file with a line "---", the YAML, and another "---".',
      'prompts/coach.md: missing.',
    ]);
    expect(problemsOf(withFile('prompts/coach.md', '---\nkey: [coach\n---\nBe kind.'))[0]).toMatch(
      /^prompts\/coach\.md: the frontmatter isn't YAML \(/,
    );
    expect(
      problemsOf(withFile('prompts/coach.md', '---\nkey: coach\nkey: interview\nversion: 1\n---\nBe kind.'))[0],
    ).toMatch(/^prompts\/coach\.md: the frontmatter isn't YAML/);
  });

  it('checks a note’s frontmatter and body', () => {
    const noTags = NOTE.replace('tags: [layer:self, topic:archetypes]', 'tags: []');
    expect(problemsOf(withFile('kb/fixture-owl.md', noTags))).toEqual([
      expect.stringMatching(/^kb\/fixture-owl\.md: tags: /),
    ]);
    const noBody = NOTE.replace('Body.', '');
    expect(problemsOf(withFile('kb/fixture-owl.md', noBody))).toEqual([
      'kb/fixture-owl.md: body: Write something here.',
    ]);
    const longBody = NOTE.replace('Body.', 'x'.repeat(20_001));
    expect(problemsOf(withFile('kb/fixture-owl.md', longBody))).toEqual([
      'kb/fixture-owl.md: body: At most 20000 characters.',
    ]);
    expect(problemsOf(withFile('kb/fixture-owl.md', '---\n- a list\n---\nBody.'))[0]).toMatch(/^kb\/fixture-owl\.md: /);
  });

  it('checks a prompt’s frontmatter and body', () => {
    expect(problemsOf(withFile('prompts/coach.md', '---\nkey: coach\n---\nBe kind.'))).toEqual([
      expect.stringMatching(/^prompts\/coach\.md: version: /),
      'prompts/coach.md: missing.',
    ]);
    expect(problemsOf(withFile('prompts/coach.md', '---\nkey: coach\nversion: 1\n---\n   \n'))).toEqual([
      'prompts/coach.md: body: Write something here.',
      'prompts/coach.md: missing.',
    ]);
    expect(
      problemsOf([...fixtureFiles(), { path: 'prompts/system.md', text: '---\nkey: system\nversion: 1\n---\nX' }]),
    ).toEqual(['prompts/system.md: key: Not one of the brand AI’s prompt keys.']);
  });

  it('refuses a file outside the three folders, of the wrong kind, or in a subfolder', () => {
    for (const path of [
      'notes.md',
      'kb/fixture-owl.json',
      'instruments/values.md',
      'kb/drafts/x.md',
      'kb/.md',
      'rater-forms/perception-rater.md',
    ])
      expect(problemsOf([...fixtureFiles(), { path, text: NOTE }])).toEqual([
        `${path}: not a seed file; the seed holds instruments/*.json, kb/*.md, prompts/*.md and rater-forms/*.json.`,
      ]);
  });

  it('refuses a NUL character, which Postgres can’t store', () => {
    expect(problemsOf(withFile('prompts/coach.md', '---\nkey: coach\nversion: 1\n---\nA\u0000B'))[0]).toBe(
      "prompts/coach.md: holds a NUL character, which the database can't store.",
    );
    const values = readFileSync(join(FIXTURE, 'instruments/values.json'), 'utf8').replace(
      'Fixture values exercise',
      'Fixture\\u0000values',
    );
    expect(problemsOf(withFile('instruments/values.json', values))[0]).toMatch(/NUL character/);
  });

  it('checks the seed as a whole unless it is partial', () => {
    const onlyCoach = [{ path: 'prompts/coach.md', text: '---\nkey: coach\nversion: 1\n---\nBe kind.' }];
    expect(problemsOf(onlyCoach)).toHaveLength(4 + PROMPT_KEYS.length - 1 + 1);
    expect(problemsOf(onlyCoach, true)).toEqual([]);
  });
});

describe('sqlString', () => {
  it('quotes a string for Postgres, doubling its quotes', () => {
    expect(sqlString("O'Brien")).toBe("'O''Brien'");
    expect(sqlString('back\\slash')).toBe("'back\\slash'");
    expect(sqlString("'; drop table brand_prompts; --")).toBe("'''; drop table brand_prompts; --'");
  });

  it('refuses a NUL character', () => {
    expect(() => sqlString('a\u0000b')).toThrow(/NUL/);
  });
});

describe('seedSql', () => {
  const result = readSeed(fixtureFiles());
  if (!result.ok) throw new Error(result.problems.join('\n'));
  const sql = seedSql(result.seed);

  it('is one transaction, with a header that says what it holds', () => {
    expect(sql).toMatch(
      /^-- Xomoni's brand seed \(#539\): 4 instruments, 3 knowledge-base notes, 27 prompts and 0 rater forms,/,
    );
    expect(sql).toMatch(/\nbegin;\n\nset local standard_conforming_strings = on;\n/);
    expect(sql.trimEnd().endsWith('commit;')).toBe(true);
  });

  it('upserts each instrument by key and version, only where it changed, and makes it the active one', () => {
    expect(sql.match(/insert into public\.brand_instruments/g)).toHaveLength(4);
    expect(sql).toContain(
      "update public.brand_instruments set active = false where key = 'archetypes' and version <> 1 and active;",
    );
    expect(sql).toContain('on conflict (key, version) do update');
    expect(sql).toContain('  where (t.schema_version, t.kind, t.definition, t.active)');
    expect(sql).toContain(
      '    is distinct from (excluded.schema_version, excluded.kind, excluded.definition, excluded.active);',
    );
  });

  it('writes each instrument whole, its scoring key included, with its defaults filled in', () => {
    const line = sql.split('\n').find((l) => l.startsWith("values ('archetypes', 1, 1, 'likert', "))!;
    const json = /'(\{.*\})'::jsonb/.exec(line)![1]!.replaceAll("''", "'");
    const definition = JSON.parse(json) as { items: { reverse: boolean; dimension: string }[] };
    expect(definition.items[0]).toEqual({
      key: 'f01',
      text: 'Fixture statement one.',
      dimension: 'fixture-owl',
      reverse: false,
    });
  });

  it('upserts each note by slug and version, and each prompt by key and version', () => {
    expect(sql.match(/insert into public\.brand_kb_entries/g)).toHaveLength(3);
    expect(sql).toContain('on conflict (slug, version) do update');
    expect(sql).toContain("array['layer:expression', 'topic:voice', 'section:voice']::text[]");
    expect(sql.match(/insert into public\.brand_prompts/g)).toHaveLength(27);
    expect(sql).toContain(
      "update public.brand_prompts set active = false where key = 'coach' and version <> 1 and active;",
    );
  });

  it('quotes what the content holds, so a quote in a prompt can’t end the statement', () => {
    expect(sql).toContain("'FIXTURE PROMPT for coach. Synthetic test data, not Xomoni''s prompt.'");
  });

  it('is the same for the same seed, whatever order the files came in', () => {
    const reversed = readSeed([...fixtureFiles()].reverse());
    if (!reversed.ok) throw new Error('expected the fixture to pass');
    expect(seedSql(reversed.seed)).toBe(sql);
    const order = [...sql.matchAll(/^-- Prompt (\S+),/gm)].map((m) => m[1]);
    expect(order).toEqual([...order].sort());
  });
});

describe('readSeed and seedSql: the five tests in contract v2 (#616)', () => {
  it('reads the synthetic v2 seed on its own, as a partial seed, with every level filled in', () => {
    const result = readSeed(v2Files(), { partial: true });
    if (!result.ok) throw new Error(result.problems.join('\n'));
    expect(result.seed.instruments.map((i) => i.key).sort()).toEqual([...TEST_KEYS].sort());
    const personality = result.seed.instruments.find((i) => i.key === 'personality')!;
    expect(
      isInstrumentV2(personality) && personality.parts[0]?.kind === 'likert' && personality.parts[0].items[0],
    ).toMatchObject({ key: 'p01', level: 'basic', reverse: false });
  });

  it('reads a whole seed with the four first tests and the five new ones side by side', () => {
    const result = readSeed([...fixtureFiles(), ...v2Files()]);
    if (!result.ok) throw new Error(result.problems.join('\n'));
    expect(result.seed.instruments).toHaveLength(9);
    expect(result.seed.instruments.filter(isInstrumentV2)).toHaveLength(5);
  });

  it('still wants the four first tests in a whole seed: the five new ones don’t replace them yet', () => {
    expect(problemsOf([...withFile('instruments/values.json', null), ...v2Files()])).toEqual([
      'instruments/values.json: missing; the brand book has four tests.',
    ]);
  });

  it('names each problem of a v2 test with its file and path', () => {
    const broken = { ...v2Test('personality'), parts: [] };
    expect(problemsOf([{ path: 'instruments/personality.json', text: JSON.stringify(broken) }], true)).toEqual([
      expect.stringMatching(/^instruments\/personality\.json: parts: /),
    ]);
  });

  it('refuses a test written in the other contract, or not one of the nine', () => {
    const v1 = readFileSync(join(FIXTURE, 'instruments/values.json'), 'utf8');
    expect(
      problemsOf(
        [{ path: 'instruments/personality.json', text: v1.replace('"key": "values"', '"key": "personality"') }],
        true,
      ),
    ).toEqual([
      'instruments/personality.json: "personality" is one of the five tests; write it in contract v2 ("schema": 2).',
    ]);
    const asV2 = { ...v2Test('personality'), key: 'values' };
    expect(problemsOf([{ path: 'instruments/values.json', text: JSON.stringify(asV2) }], true)).toEqual([
      'instruments/values.json: "values" is one of the four first tests; write it without "schema".',
    ]);
    const unknown = { ...v2Test('personality'), key: 'astrology' };
    expect(problemsOf([{ path: 'instruments/astrology.json', text: JSON.stringify(unknown) }], true)).toEqual([
      `instruments/astrology.json: not one of the five tests (${TEST_KEYS.join(', ')}).`,
    ]);
  });

  it('writes a v2 test with schema_version 2 and the kind parts, whole, its scoring key and norms included', () => {
    const result = readSeed(v2Files(), { partial: true });
    if (!result.ok) throw new Error(result.problems.join('\n'));
    const sql = seedSql(result.seed);
    expect(sql).toContain('-- Instrument personality, version 1, contract v2');
    const line = sql.split('\n').find((l) => l.startsWith("values ('personality', 1, 2, 'parts', "))!;
    const definition = JSON.parse(/'(\{.*\})'::jsonb/.exec(line)![1]!.replaceAll("''", "'")) as Record<string, unknown>;
    expect(definition).toMatchObject({ schema: 2, key: 'personality', norms: { sample: { size: 1000 } } });
    expect(JSON.stringify(definition)).toContain('"dimension":"fixture-wind","reverse":true');
  });
});

describe('readSeed and seedSql: the raters’ form (#619)', () => {
  it('reads it beside a whole seed, or on its own as a partial seed', () => {
    const whole = readSeed([...fixtureFiles(), raterFormFile()]);
    if (!whole.ok) throw new Error(whole.problems.join('\n'));
    expect(whole.seed.raterForms.map((form) => [form.key, form.version])).toEqual([['perception-rater', 1]]);
    expect(readSeed([raterFormFile()], { partial: true }).ok).toBe(true);
    // Not required yet: the seed passes without it.
    expect(readSeed(fixtureFiles()).ok).toBe(true);
  });

  it('names each problem of a broken form by file and path, a file that isn’t JSON, and a wrong name or key', () => {
    expect(problemsOf([raterFormFile({ questions: [] })], true)).toEqual([
      expect.stringMatching(/^rater-forms\/perception-rater\.json: questions: /),
    ]);
    expect(problemsOf([raterFormFile({ contact: '[privacy contact]' })], true)).toEqual([
      expect.stringMatching(/^rater-forms\/perception-rater\.json: .*contact/),
    ]);
    expect(problemsOf([{ path: 'rater-forms/perception-rater.json', text: '{ "key": ' }], true)).toEqual([
      expect.stringMatching(/^rater-forms\/perception-rater\.json: not JSON \(/),
    ]);
    expect(problemsOf([raterFormFile({}, 'raters')], true)).toEqual([
      'rater-forms/raters.json: its key is "perception-rater"; name the file after its key.',
    ]);
    expect(problemsOf([raterFormFile({ key: 'friends-form' }, 'friends-form')], true)).toEqual([
      'rater-forms/friends-form.json: not the raters\' form; links are made for "perception-rater" only.',
    ]);
  });

  it('upserts it by key and version, only where it changed, and makes it the active one', () => {
    const result = readSeed([...fixtureFiles(), raterFormFile({ welcome: "Fixture: [name]'s welcome." })]);
    if (!result.ok) throw new Error(result.problems.join('\n'));
    const sql = seedSql(result.seed);
    expect(sql).toMatch(/27 prompts and 1 rater forms,/);
    expect(sql).toContain('-- Rater form perception-rater, version 1');
    expect(sql).toContain(
      "update public.brand_rater_forms set active = false where key = 'perception-rater' and version <> 1 and active;",
    );
    expect(sql).toContain('  where (t.definition, t.active) is distinct from (excluded.definition, excluded.active);');
    const line = sql.split('\n').find((l) => l.startsWith("values ('perception-rater', 1, "))!;
    const definition = JSON.parse(/'(\{.*\})'::jsonb/.exec(line)![1]!.replaceAll("''", "'")) as Record<string, unknown>;
    expect(definition).toMatchObject({ key: 'perception-rater', version: 1, welcome: "Fixture: [name]'s welcome." });
    // After the prompts, before the commit.
    expect(sql.indexOf('-- Rater form')).toBeGreaterThan(sql.lastIndexOf('-- Prompt '));
    expect(sql.indexOf('-- Rater form')).toBeLessThan(sql.lastIndexOf('commit;'));
  });
});
