import { describe, expect, it } from 'vitest';
import archetypeShadow from '@test/fixtures/brand-seed-v2/instruments/archetype-shadow.json';
import brandPerception from '@test/fixtures/brand-seed-v2/instruments/brand-perception.json';
import personality from '@test/fixtures/brand-seed-v2/instruments/personality.json';
import strengthsCareer from '@test/fixtures/brand-seed-v2/instruments/strengths-career.json';
import valuesWhy from '@test/fixtures/brand-seed-v2/instruments/values-why.json';
import valuesV1 from '@test/fixtures/brand-seed/instruments/values.json';
import {
  ADULT_AGE,
  AGE_CONFIRMATION,
  DEFAULT_WRITTEN_LENGTH,
  GATED_PART_KINDS,
  INSTRUMENT_SCHEMA_V2,
  type InstrumentV2,
  LEVELS,
  PART_KINDS,
  RATER_MINIMUM,
  RATER_PART_KINDS,
  SCORE_MODES,
  TEST_KEYS,
  V2_ROW_KIND,
  advancedOnlyKeys,
  isInstrumentV2,
  isTestKey,
  isV2Definition,
  levelKeys,
  parseAnyInstrument,
  parseInstrumentV2,
  publicInstrumentV2,
} from './instrument-v2';

// The synthetic v2 seed (test/fixtures/brand-seed-v2): made-up tests in the five tests' shape, with every kind of
// part between them. Each refusal below breaks one fixture in one place, by path.
const FIXTURES = {
  personality,
  'values-why': valuesWhy,
  'strengths-career': strengthsCareer,
  'archetype-shadow': archetypeShadow,
  'brand-perception': brandPerception,
} as const;

type FixtureKey = keyof typeof FIXTURES;

/** Removes the field at a path, in a change. */
const REMOVE = Symbol('remove');

/** A change to a test: the path, dotted (`parts.0.items.1.level`), and the new value or `REMOVE`. */
type Change = readonly [string, unknown];

/** The object or array a path's last step is in, and that step. */
function container(root: unknown, path: string): { parent: Record<string, unknown>; last: string } {
  const steps = path.split('.');
  let node = root;
  for (const step of steps.slice(0, -1)) node = (node as Record<string, unknown>)[step];
  return { parent: node as Record<string, unknown>, last: steps.at(-1)! };
}

/** The value at a path. */
function get(root: unknown, path: string): unknown {
  const { parent, last } = container(root, path);
  return parent[last];
}

/** A fresh copy of a fixture test with `changes` made, in order. */
function changed(key: FixtureKey, ...changes: Change[]): unknown {
  const test: unknown = structuredClone(FIXTURES[key]);
  for (const [path, value] of changes) {
    const { parent, last } = container(test, path);
    if (value === REMOVE) {
      if (Array.isArray(parent)) parent.splice(Number(last), 1);
      else Reflect.deleteProperty(parent, last);
    } else parent[last] = value;
  }
  return test;
}

/** The problems a definition has, or [] when it passes. */
function problems(json: unknown): string[] {
  const result = parseInstrumentV2(json);
  return result.ok ? [] : result.problems;
}

/** The problems of `key`'s fixture after `changes`. */
function broken(key: FixtureKey, ...changes: Change[]): string[] {
  return problems(changed(key, ...changes));
}

/** A definition that must pass, checked. */
function parsed(json: unknown): InstrumentV2 {
  const result = parseInstrumentV2(json);
  if (!result.ok) throw new Error(result.problems.join('\n'));
  return result.instrument;
}

const BASIC_NONE = 'The basic level asks nothing: make at least one part basic.';
const BASIC_IN_ADVANCED = 'An advanced part can’t hold a basic question.';

describe('the five tests', () => {
  it('are named, in order, with the contract’s lists', () => {
    expect(TEST_KEYS).toEqual([
      'personality',
      'values-why',
      'strengths-career',
      'archetype-shadow',
      'brand-perception',
    ]);
    expect(INSTRUMENT_SCHEMA_V2).toBe(2);
    expect(V2_ROW_KIND).toBe('parts');
    expect(LEVELS).toEqual(['basic', 'advanced']);
    expect(PART_KINDS).toEqual([
      'likert',
      'choice',
      'forced-choice',
      'cards',
      'sliders',
      'written',
      'gated',
      'rater-form',
    ]);
    expect(GATED_PART_KINDS).toEqual(['likert', 'choice', 'forced-choice', 'cards', 'sliders', 'written']);
    expect(RATER_PART_KINDS).toEqual(['likert', 'choice', 'written']);
    expect(SCORE_MODES).toEqual(['dimension', 'centred', 'none']);
    expect(ADULT_AGE).toBe(18);
    expect(RATER_MINIMUM).toBe(3);
  });

  it('tells their keys apart from anything else', () => {
    for (const key of TEST_KEYS) expect(isTestKey(key)).toBe(true);
    for (const value of ['values', 'big-five', 'Personality', '', null, 3]) expect(isTestKey(value)).toBe(false);
  });

  it('each have a synthetic fixture that passes', () => {
    for (const [key, json] of Object.entries(FIXTURES)) expect([key, problems(json)]).toEqual([key, []]);
  });

  it('use every kind of part between them, nested ones included', () => {
    const kinds = new Set<string>();
    for (const json of Object.values(FIXTURES))
      for (const part of parsed(structuredClone(json)).parts) {
        kinds.add(part.kind);
        if (part.kind === 'gated' || part.kind === 'rater-form') for (const n of part.parts) kinds.add(n.kind);
      }
    expect([...kinds].sort()).toEqual([...PART_KINDS].sort());
  });
});

describe('the two contracts side by side', () => {
  it('checks a definition with "schema" as v2, and one without as the first contract', () => {
    expect(isV2Definition(personality)).toBe(true);
    expect(isV2Definition(valuesV1)).toBe(false);
    for (const value of [null, 'schema', [], 2]) expect(isV2Definition(value)).toBe(false);
    const v2 = parseAnyInstrument(personality);
    expect(v2.ok && isInstrumentV2(v2.instrument)).toBe(true);
    const v1 = parseAnyInstrument(valuesV1);
    expect(v1.ok && !isInstrumentV2(v1.instrument)).toBe(true);
  });

  it('refuses a first-contract definition that says "schema", by the v2 rules', () => {
    const result = parseAnyInstrument({ ...valuesV1, schema: 2 });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems).toContain('parts: Invalid input: expected array, received undefined');
  });
});

describe('defaults and levels', () => {
  it('fills a question’s level from its part’s, and a nested part’s from its section’s', () => {
    const test = parsed(valuesWhy);
    const values = test.parts[0]!;
    expect(values.kind === 'likert' && values.items.map((i) => i.level)).toEqual([
      'basic',
      'basic',
      'basic',
      'basic',
      'advanced',
      'advanced',
    ]);
    const gated = test.parts[5]!;
    expect(gated.kind === 'gated' && gated.parts.map((p) => p.level)).toEqual(['advanced', 'advanced', 'advanced']);
    const domains = gated.kind === 'gated' ? gated.parts[0] : undefined;
    expect(domains?.kind === 'likert' && domains.items.every((i) => i.level === 'advanced')).toBe(true);
    const cards = test.parts[1]!;
    expect(cards.kind === 'cards' && cards.note?.level).toBe('advanced');
  });

  it('fills a Likert part’s scoring and reverse, a choice’s pick and required, a prompt’s defaults, the dimensions', () => {
    const meaning = parsed(valuesWhy).parts[4]!;
    expect(meaning.kind === 'likert' && [meaning.score, meaning.items[0]!.reverse]).toEqual(['dimension', false]);
    const why = parsed(valuesWhy).parts[2]!;
    expect(why.kind === 'written' && why.items[1]).toMatchObject({
      lines: 'many',
      maxLength: DEFAULT_WRITTEN_LENGTH,
      skippable: true,
      private: true,
    });
    const scenarios = parsed(archetypeShadow).parts[1]!;
    expect(scenarios.kind === 'choice' && scenarios.items[0]).toMatchObject({
      pick: { min: 1, max: 1 },
      required: true,
    });
    const noDimensions = changed('brand-perception', ['dimensions', REMOVE], ['parts.2', REMOVE]);
    expect(parsed(noDimensions).dimensions).toEqual([]);
    expect(parsed(changed('personality', ['attribution.urls', REMOVE])).attribution?.urls).toEqual([]);
  });

  it('asks at basic only basic questions, and at advanced every one, basic’s in the same order', () => {
    for (const json of Object.values(FIXTURES)) {
      const test = parsed(json);
      const basic = levelKeys(test, 'basic');
      const advanced = levelKeys(test, 'advanced');
      expect(basic.length).toBeGreaterThan(0);
      expect(advanced.filter((k) => basic.includes(k))).toEqual(basic);
      expect(advancedOnlyKeys(test)).toEqual(advanced.filter((k) => !basic.includes(k)));
      expect(new Set(advanced).size).toBe(advanced.length);
    }
  });

  it('lists the keys as a person answers them: a gated section’s opt-in and mood around its parts', () => {
    const test = parsed(archetypeShadow);
    expect(levelKeys(test, 'basic')).toEqual(['a01', 'a02', 'a03', 'a04', 'sc1']);
    expect(advancedOnlyKeys(test)).toEqual([
      'a05',
      'a06',
      'fc01',
      'shadow',
      'mood-before',
      't01',
      't02',
      'irritation',
      'admiration',
      'mood-after',
    ]);
  });

  it('keeps a cards part’s ranking under its own key, asked at basic only when basic ranks', () => {
    expect(levelKeys(parsed(valuesWhy), 'basic')).toEqual([
      'v01',
      'v02',
      'v03',
      'v04',
      'c-amber',
      'c-basil',
      'c-cedar',
      'value-cards',
      'why-basic',
    ]);
    const later = parsed(
      changed(
        'values-why',
        ['parts.1.level', 'advanced'],
        ['parts.1.cards.3.level', REMOVE],
        ['parts.1.cards.4.level', REMOVE],
        ['parts.1.rank.basic', REMOVE],
        ['parts.1.note.level', REMOVE],
      ),
    );
    expect(levelKeys(later, 'basic')).not.toContain('value-cards');
    expect(advancedOnlyKeys(later)).toContain('value-cards');
  });

  it('leaves a rater form out of the person’s keys: others answer it', () => {
    const keys = levelKeys(parsed(brandPerception), 'advanced');
    for (const key of ['raters', 'about-you', 'relationship', 'rated', 'best-story']) expect(keys).not.toContain(key);
  });
});

describe('what a person sees', () => {
  it('has every word, but no scoring key and no norms', () => {
    for (const json of Object.values(FIXTURES)) {
      const shown = JSON.stringify(publicInstrumentV2(parsed(json)));
      for (const hidden of [
        '"dimension"',
        '"reverse"',
        '"tags"',
        '"points"',
        '"score"',
        '"norms"',
        '"sample"',
        'Synthetic norm sample"',
      ])
        expect([parsed(json).key, hidden, shown.includes(hidden)]).toEqual([parsed(json).key, hidden, false]);
    }
  });

  it('keeps the test’s shape: its parts, levels, scales, piles, poles, prompts, gate and rater form', () => {
    const values = publicInstrumentV2(parsed(valuesWhy));
    expect(values).toMatchObject({ schema: 2, key: 'values-why', version: 1 });
    expect(values.parts.map((p) => [p.key, p.kind, p.level])).toEqual([
      ['values', 'likert', 'basic'],
      ['value-cards', 'cards', 'basic'],
      ['why', 'written', 'basic'],
      ['lifestyle', 'sliders', 'advanced'],
      ['meaning', 'likert', 'advanced'],
      ['unlived', 'gated', 'advanced'],
    ]);
    expect(values.parts[1]).toMatchObject({
      piles: [{ key: 'very', label: 'Synthetic pile: very', maxShare: 0.5 }, { key: 'some' }, { key: 'less' }],
      cards: expect.arrayContaining([
        { key: 'c-amber', level: 'basic', name: 'Synthetic card 1', meaning: 'A made-up card.' },
        { key: 'c-dune', level: 'advanced', name: 'Synthetic card 4' },
      ]),
      rank: { from: ['very', 'some'], basic: 2, advanced: 3 },
    });
    expect(values.parts[3]).toMatchObject({
      scale: { min: -3, max: 3 },
      importance: { max: 5 },
      items: [{ key: 'l-one', left: { label: 'Synthetic left 1' } }, { right: { label: 'Synthetic right 2' } }],
    });
    expect(values.parts[5]).toMatchObject({ minAge: 18, gate: { confirm: [{ key: 'opt-in' }] } });
    const perception = publicInstrumentV2(parsed(brandPerception));
    expect(perception.parts[0]).toMatchObject({
      options: expect.arrayContaining([{ key: 'w1', text: 'Synthetic word 1' }]),
    });
    expect(perception.parts[4]).toMatchObject({ kind: 'rater-form', raters: { showAfter: 3 } });
    expect(perception.dimensions[0]).toEqual({
      key: 'fixture-pull',
      name: 'Fixture Pull',
      description: 'A made-up dimension for tests.',
    });
  });

  it('shows the credit of items that aren’t Xomoni’s own', () => {
    expect(publicInstrumentV2(parsed(personality)).attribution).toEqual({
      text: 'Synthetic credit: a made-up public item pool, used for tests.',
      urls: ['https://example.com/fixture-item-pool'],
    });
    expect(publicInstrumentV2(parsed(valuesWhy))).not.toHaveProperty('attribution');
  });
});

describe('refusals: the test', () => {
  it('wants "schema": 2, a key, a version, a title and an intro, and nothing else', () => {
    expect(broken('personality', ['schema', 3])).toEqual(['schema: A v2 test says "schema": 2.']);
    expect(broken('personality', ['key', 'Personality'])).toEqual([
      'key: Use 1 to 40 of a-z, 0-9 and -, starting with a letter or digit.',
    ]);
    expect(broken('personality', ['version', 0])[0]).toMatch(/^version: /);
    expect(broken('personality', ['title', '  '])).toEqual(['title: Write something here.']);
    expect(broken('personality', ['intro', 'A <b>bold</b> intro'])).toEqual([
      'intro: Plain text only, with no HTML tags.',
    ]);
    expect(broken('personality', ['notes', 'extra'])[0]).toMatch(/notes/);
    expect(broken('personality', ['minutes.basic', 0])[0]).toMatch(/^minutes\.basic: /);
  });

  it('wants one to twenty parts, each of a known kind', () => {
    expect(broken('personality', ['parts', []])).toEqual([expect.stringMatching(/^parts: /)]);
    expect(broken('personality', ['parts.0.kind', 'quiz'])).toEqual([
      "parts.0.kind: A part's kind is one of likert, choice, forced-choice, cards, sliders, written, gated, rater-form.",
    ]);
  });

  it('wants a level on every top-level part, basic or advanced', () => {
    expect(broken('personality', ['parts.0.level', REMOVE])[0]).toMatch(/^parts\.0\.level: /);
    expect(broken('personality', ['parts.0.level', 'pro'])).toEqual(['parts.0.level: A level is basic or advanced.']);
    expect(broken('personality', ['parts.0.items.0.level', 'free'])).toEqual([
      'parts.0.items.0.level: A level is basic or advanced.',
    ]);
  });

  it('refuses a basic question in an advanced part, and a test whose basic level asks nothing', () => {
    expect(broken('personality', ['parts.0.level', 'advanced'])).toEqual([`parts: ${BASIC_NONE}`]);
    expect(broken('personality', ['parts.0.level', 'advanced'], ['parts.0.items.0.level', 'basic'])).toEqual([
      `parts.0.items.0.level: ${BASIC_IN_ADVANCED}`,
    ]);
    expect(broken('values-why', ['parts.5.parts.1.level', 'basic'])).toEqual([
      `parts.5.parts.1.level: ${BASIC_IN_ADVANCED}`,
    ]);
    expect(broken('values-why', ['parts.5.parts.1.items.0.level', 'basic'])).toEqual([
      `parts.5.parts.1.items.0.level: ${BASIC_IN_ADVANCED}`,
    ]);
    expect(broken('values-why', ['parts.3.items.0.level', 'basic'])).toEqual([
      `parts.3.items.0.level: ${BASIC_IN_ADVANCED}`,
    ]);
    expect(broken('archetype-shadow', ['parts.2.blocks.0.level', 'basic'])).toEqual([
      `parts.2.blocks.0.level: ${BASIC_IN_ADVANCED}`,
    ]);
  });

  it('wants every key a person’s answers are kept under once in the test', () => {
    expect(broken('personality', ['parts.0.items.1.key', 'p01'])).toEqual([
      'parts.0.items.1.key: The key "p01" is used twice in this test.',
    ]);
    expect(broken('values-why', ['parts.2.items.0.key', 'v01'])).toEqual([
      'parts.2.items.0.key: The key "v01" is used twice in this test.',
    ]);
    expect(broken('values-why', ['parts.2.key', 'values'])).toEqual([
      'parts.2.key: The key "values" is used twice in this test.',
    ]);
    expect(broken('values-why', ['parts.5.mood.before.key', 'm01'])).toEqual([
      'parts.5.mood.before.key: The key "m01" is used twice in this test.',
    ]);
  });

  it('gives each rater form its own keys, which may mirror the person’s, but each once', () => {
    expect(problems(brandPerception)).toEqual([]);
    expect(broken('brand-perception', ['parts.4.parts.2.items.0.key', 'visible'])).toEqual([
      'parts.4.parts.2.items.0.key: The key "visible" is used twice in this test.',
    ]);
  });

  it('wants its dimensions and domains named once, used, and in place', () => {
    expect(broken('personality', ['parts.0.items.0.dimension', 'fixture-fog'])).toEqual([
      'parts.0.items.0.dimension: No dimension "fixture-fog".',
    ]);
    expect(
      broken('personality', ['dimensions.4', { key: 'fixture-mist', name: 'Mist', description: 'Unused.' }]),
    ).toEqual(['dimensions.4: Nothing in this test measures "fixture-mist".']);
    expect(broken('personality', ['dimensions.1.key', 'fixture-cloud'])).toContain(
      'dimensions.1.key: The key "fixture-cloud" is used twice.',
    );
    expect(broken('personality', ['dimensions.0.domain', 'fixture-land'])).toEqual([
      'dimensions.0.domain: No domain "fixture-land".',
    ]);
    expect(broken('personality', ['domains.2', { key: 'fixture-land', name: 'Land', description: 'Empty.' }])).toEqual([
      'domains.2: No dimension is in the domain "fixture-land".',
    ]);
  });

  it('wants tags as words or facets with values, each once', () => {
    expect(broken('strengths-career', ['parts.0.items.0.tags', ['Family:Make']])).toEqual([
      'parts.0.items.0.tags.0: A tag is a word, or a facet and a value: "type:observable".',
    ]);
    expect(broken('strengths-career', ['parts.0.items.0.tags', ['family:make', 'family:make']])).toEqual([
      'parts.0.items.0.tags.1: The tag "family:make" is there twice.',
    ]);
  });
});

describe('refusals: scales', () => {
  it('wants a scale going up, of at most 11 whole points from −10 to 10', () => {
    expect(broken('personality', ['parts.0.scale.max', 1])).toEqual(['parts.0.scale.max: max must be above min.']);
    expect(
      broken('personality', [
        'parts.0.scale',
        {
          min: -1,
          max: 10,
          anchors: [
            { point: -1, label: 'A' },
            { point: 10, label: 'B' },
          ],
        },
      ]),
    ).toEqual(['parts.0.scale.max: A scale has at most 11 points.']);
    expect(broken('personality', ['parts.0.scale.max', 11])[0]).toBe('parts.0.scale.max: A point is at most 10.');
    expect(broken('personality', ['parts.0.scale.min', 1.5])[0]).toBe(
      'parts.0.scale.min: A point of a scale is a whole number.',
    );
  });

  it('wants a label for each point, or anchors for its ends, not both', () => {
    expect(broken('personality', ['parts.0.scale.labels', ['A', 'B']])).toEqual([
      'parts.0.scale.labels: One label for each point of the scale.',
    ]);
    expect(broken('personality', ['parts.0.scale.labels', REMOVE])).toEqual([
      'parts.0.scale: Give the scale a label for each point, or anchors for its ends.',
    ]);
    expect(
      broken('personality', [
        'parts.0.scale.anchors',
        [
          { point: 1, label: 'Low' },
          { point: 5, label: 'High' },
        ],
      ]),
    ).toEqual(['parts.0.scale: Give the scale its labels or its anchors, not both.']);
  });

  it('wants anchors on the scale, going up, both ends anchored', () => {
    const anchors = 'parts.1.scale.anchors';
    expect(broken('brand-perception', [`${anchors}.1.point`, 9])).toEqual([
      `${anchors}.1.point: An anchor is a point of the scale.`,
      `${anchors}.2.point: Anchors go up the scale, each point once.`,
    ]);
    expect(broken('brand-perception', [`${anchors}.1.point`, 1])).toEqual([
      `${anchors}.1.point: Anchors go up the scale, each point once.`,
    ]);
    expect(broken('brand-perception', [`${anchors}.2.point`, 6])).toEqual([
      `${anchors}: Anchor both ends of the scale.`,
    ]);
    expect(broken('brand-perception', [anchors, [{ point: 1, label: 'Low' }]])).toEqual([
      `${anchors}: Anchor both ends of the scale.`,
    ]);
  });
});

describe('refusals: Likert parts', () => {
  it('wants each scored item to name its dimension, and an unscored one to name none, never reversed', () => {
    expect(broken('personality', ['parts.0.items.0.dimension', REMOVE])).toEqual([
      'parts.0.items.0.dimension: Name the dimension this item scores.',
    ]);
    expect(broken('brand-perception', ['parts.1.items.0.dimension', 'fixture-pull'])).toEqual([
      'parts.1.items.0.dimension: A part that isn’t scored names no dimension.',
    ]);
    expect(broken('brand-perception', ['parts.1.items.0.reverse', true])).toEqual([
      'parts.1.items.0.reverse: Only a scored item is reversed.',
    ]);
    expect(broken('personality', ['parts.0.score', 'ipsative'])).toEqual([
      'parts.0.score: Score by dimension, centred, or none.',
    ]);
  });

  it('centres a score only over two dimensions or more', () => {
    expect(broken('values-why', ['parts.4.score', 'centred'])).toEqual([]);
    expect(broken('values-why', ['parts.4.score', 'centred'], ['parts.4.items.1.dimension', 'fixture-found'])).toEqual([
      'parts.4.score: Centred scoring needs at least two dimensions.',
      'dimensions.5: Nothing in this test measures "fixture-seek".',
    ]);
  });

  it('wants two or three columns, each once, their anchors on the scale', () => {
    expect(broken('brand-perception', ['parts.1.columns.1', REMOVE])).toEqual([
      'parts.1.columns: Two or three columns, or none.',
    ]);
    expect(broken('brand-perception', ['parts.1.columns.1.key', 'now'])).toEqual([
      'parts.1.columns.1.key: The key "now" is used twice.',
    ]);
    expect(broken('values-why', ['parts.5.parts.0.columns.1.anchors.1.point', 7])).toEqual([
      'parts.5.parts.0.columns.1.anchors: Anchor both ends of the scale.',
    ]);
  });
});

describe('refusals: choices', () => {
  it('wants each question’s options of its own or the part’s, never both, never neither', () => {
    const own = [
      { key: 'x', text: 'X' },
      { key: 'y', text: 'Y' },
    ];
    expect(broken('brand-perception', ['parts.0.items.0.options', own])).toEqual([
      'parts.0.items.0.options: This question has its own options and the part’s; keep one.',
    ]);
    expect(broken('archetype-shadow', ['parts.1.items.0.options', REMOVE])).toEqual([
      'parts.1.items.0.options: Give the question its options, or the part shared ones.',
    ]);
    expect(broken('archetype-shadow', ['parts.1.items.0.options.1.key', 'sc1a'])).toEqual([
      'parts.1.items.0.options.1.key: The key "sc1a" is used twice.',
    ]);
    expect(broken('brand-perception', ['parts.0.options.1.key', 'w1'])).toEqual([
      'parts.0.options.1.key: The key "w1" is used twice.',
    ]);
  });

  it('wants a pick from one to as many options as there are, its min at most its max', () => {
    expect(broken('brand-perception', ['parts.0.items.0.pick', { min: 5, max: 9 }])).toEqual([
      'parts.0.items.0.pick.max: There are only 8 options to pick from.',
    ]);
    expect(broken('brand-perception', ['parts.0.items.0.pick', { min: 6, max: 5 }])).toEqual([
      'parts.0.items.0.pick.min: min is at most max.',
    ]);
    expect(broken('brand-perception', ['parts.0.items.0.pick', { min: 0, max: 5 }])).toEqual([
      'parts.0.items.0.pick.min: Pick at least one.',
    ]);
  });
});

describe('refusals: forced choices', () => {
  it('wants blocks of three to six statements, each once, measuring different dimensions', () => {
    expect(
      broken('archetype-shadow', ['parts.2.blocks.0.statements.3', REMOVE], ['parts.2.blocks.0.statements.2', REMOVE]),
    ).toContain('parts.2.blocks.0.statements: A block has 3 to 6 statements.');
    expect(broken('archetype-shadow', ['parts.2.blocks.0.statements.1.dimension', 'fixture-owl'])).toEqual([
      'parts.2.blocks.0.statements.1.dimension: A block’s statements measure different dimensions.',
    ]);
    expect(broken('archetype-shadow', ['parts.2.blocks.0.statements.1.key', 'fc01a'])).toEqual([
      'parts.2.blocks.0.statements.1.key: The key "fc01a" is used twice.',
    ]);
    expect(broken('archetype-shadow', ['parts.2.labels.most', ''])).toEqual([
      'parts.2.labels.most: Write something here.',
    ]);
  });
});

describe('refusals: cards', () => {
  it('wants two to five piles, each once, with a share above 0 and at most 1', () => {
    expect(broken('values-why', ['parts.1.piles', [{ key: 'very', label: 'V', points: 3 }]])).toEqual([
      'parts.1.piles: Two to five piles.',
      'parts.1.rank.from.1: No pile "some".',
    ]);
    expect(broken('values-why', ['parts.1.piles.1.key', 'very'])).toEqual([
      'parts.1.piles.1.key: The key "very" is used twice.',
      'parts.1.rank.from.1: No pile "some".',
    ]);
    expect(broken('values-why', ['parts.1.piles.0.maxShare', 0])).toEqual([
      'parts.1.piles.0.maxShare: A share is above 0.',
    ]);
  });

  it('ranks from its own piles, at advanced at least as many as at basic, never more than there are', () => {
    expect(broken('values-why', ['parts.1.rank.from', ['very', 'none']])).toEqual([
      'parts.1.rank.from.1: No pile "none".',
    ]);
    expect(broken('values-why', ['parts.1.rank.from', ['very', 'very']])).toEqual([
      'parts.1.rank.from.1: Each pile once.',
    ]);
    expect(broken('values-why', ['parts.1.rank.advanced', 1])).toEqual([
      'parts.1.rank.advanced: The advanced level ranks at least as many cards as the basic one.',
    ]);
    expect(broken('values-why', ['parts.1.rank.advanced', 6])).toEqual([
      'parts.1.rank.advanced: There are only 5 cards to rank.',
    ]);
  });

  it('ranks at basic only the cards basic sorts', () => {
    expect(broken('values-why', ['parts.1.rank.basic', REMOVE])).toEqual([
      'parts.1.rank.basic: Say how many cards the basic level ranks.',
    ]);
    expect(
      broken(
        'values-why',
        ['parts.1.rank.basic', 3],
        ['parts.1.rank.advanced', 4],
        ['parts.1.cards.2.level', 'advanced'],
      ),
    ).toEqual(['parts.1.rank.basic: The basic level sorts only 2 cards.']);
    expect(
      broken(
        'values-why',
        ['parts.1.level', 'advanced'],
        ['parts.1.cards.3.level', REMOVE],
        ['parts.1.cards.4.level', REMOVE],
        ['parts.1.note.level', REMOVE],
      ),
    ).toEqual(['parts.1.rank.basic: No card is sorted at the basic level; leave basic out.']);
    expect(broken('values-why', ['parts.1.level', 'advanced'], ['parts.1.note.level', 'basic'])).toContain(
      `parts.1.note.level: ${BASIC_IN_ADVANCED}`,
    );
  });
});

describe('refusals: sliders and written prompts', () => {
  it('wants a slider’s scale centred on 0', () => {
    expect(broken('values-why', ['parts.3.scale.min', -2], ['parts.3.scale.anchors.0.point', -2])).toEqual([
      'parts.3.scale.min: A two-pole slider is centred on 0: its min is −max.',
    ]);
    expect(broken('values-why', ['parts.3.importance.max', 1])[0]).toMatch(/^parts\.3\.importance\.max: /);
  });

  it('wants a written prompt of at most 4,000 characters, on one line or many', () => {
    expect(broken('values-why', ['parts.2.items.0.maxLength', 4001])[0]).toMatch(/^parts\.2\.items\.0\.maxLength: /);
    expect(broken('values-why', ['parts.2.items.0.lines', 'two'])).toEqual([
      'parts.2.items.0.lines: One line or many.',
    ]);
    expect(broken('values-why', ['parts.2.items.0.timerMinutes', 0])[0]).toMatch(/^parts\.2\.items\.0\.timerMinutes: /);
  });
});

describe('refusals: gated sections', () => {
  it('is for people 18 or over, asks for a confirmation, each once', () => {
    expect(broken('values-why', ['parts.5.minAge', 16])).toEqual([
      'parts.5.minAge: A gated section is for people 18 or over: its minAge is 18.',
    ]);
    expect(broken('values-why', ['parts.5.gate.confirm', []])).toEqual([
      'parts.5.gate.confirm: Ask for at least one confirmation.',
    ]);
    const twice = [
      { key: 'opt-in', text: 'Synthetic: I choose to go on.' },
      { key: 'opt-in', text: 'Synthetic: again.' },
    ];
    expect(broken('values-why', ['parts.5.gate.confirm', twice])).toEqual([
      'parts.5.gate.confirm.1.key: The key "opt-in" is used twice.',
    ]);
    expect(broken('values-why', ['parts.5.title', REMOVE])[0]).toMatch(/^parts\.5\.title: /);
  });

  it('leaves the age to the page: a confirmation that asks it is refused (#617, two boxes)', () => {
    const asking = (text: string) => [
      { key: 'age', text },
      { key: 'opt-in', text: 'Synthetic: I choose to go on.' },
    ];
    const refusal =
      'parts.5.gate.confirm.0.text: The page asks the age itself (minAge 18): leave it out of the confirmations.';
    for (const text of ['I am 18 or over.', 'I am 18 or older.', 'I am over eighteen.', 'I am 21 years old or older.'])
      expect(broken('values-why', ['parts.5.gate.confirm', asking(text)]), text).toEqual([refusal]);
    expect(broken('values-why', ['parts.5.gate.confirm', asking('I know I can stop at any time.')])).toEqual([]);
    expect(AGE_CONFIRMATION.test('I understand this is reflection, not therapy.')).toBe(false);
  });

  it('checks the mood before and after, its low mark on its scale', () => {
    expect(broken('values-why', ['parts.5.mood', REMOVE])[0]).toMatch(/^parts\.5\.mood: /);
    expect(broken('values-why', ['parts.5.mood.after', REMOVE])[0]).toMatch(/^parts\.5\.mood\.after: /);
    expect(broken('values-why', ['parts.5.mood.lowAt', 9])).toEqual([
      'parts.5.mood.lowAt: The low mark is a point of the mood’s scale.',
    ]);
  });

  it('holds no gated section or rater form', () => {
    const nested = get(changed('values-why'), 'parts.5');
    expect(broken('values-why', ['parts.5.parts.3', nested])).toEqual([
      'parts.5.parts.3.kind: A gated section holds only likert, choice, forced-choice, cards, sliders, written parts.',
    ]);
    const raters = get(changed('brand-perception'), 'parts.4');
    expect(broken('values-why', ['parts.5.parts.3', raters])[0]).toBe(
      'parts.5.parts.3.kind: A gated section holds only likert, choice, forced-choice, cards, sliders, written parts.',
    );
  });
});

describe('refusals: rater forms', () => {
  it('shows nothing until three raters have answered, and can reach that', () => {
    expect(broken('brand-perception', ['parts.4.raters.showAfter', 2])).toEqual([
      'parts.4.raters.showAfter: Nothing from raters is shown until at least 3 have answered.',
    ]);
    expect(broken('brand-perception', ['parts.4.raters.min', 11])).toEqual(['parts.4.raters.min: min is at most max.']);
    expect(broken('brand-perception', ['parts.4.raters.max', 3], ['parts.4.raters.showAfter', 4])).toEqual([
      'parts.4.raters.showAfter: Results would never show: showAfter is at most max.',
    ]);
  });

  it('holds only Likert, choice and written parts', () => {
    const cards = get(changed('values-why'), 'parts.1');
    expect(broken('brand-perception', ['parts.4.parts.3', cards])[0]).toBe(
      'parts.4.parts.3.kind: A rater form holds only likert, choice, written parts.',
    );
  });
});

describe('the references', () => {
  it('are a list of citations with an https link or none, empty when a test has none', () => {
    expect(parsed(personality).references).toHaveLength(2);
    expect(parsed(valuesWhy).references).toEqual([
      { cite: 'Synthetic, B. (2026). A made-up source with no link.', url: '' },
    ]);
    expect(parsed(strengthsCareer).references).toEqual([]);
  });

  it('are shown to the person, for the results page’s sources list', () => {
    expect(publicInstrumentV2(parsed(personality)).references).toEqual([
      {
        cite: 'Synthetic, A. (2026). A made-up item pool for tests. Nowhere Press.',
        url: 'https://example.com/fixture-item-pool',
      },
      { cite: 'Synthetic norm sample (2026). Made-up norms for tests.', url: 'https://example.com/fixture-norms' },
    ]);
    expect(publicInstrumentV2(parsed(archetypeShadow)).references).toEqual([]);
  });

  it('refuse a link that isn’t https, a citation that isn’t plain text, and any other field', () => {
    const https = 'A reference links to an https page, or to none ("").';
    expect(broken('personality', ['references.0.url', 'http://example.com/x'])).toEqual([`references.0.url: ${https}`]);
    expect(broken('personality', ['references.0.url', 'javascript:alert(1)'])).toEqual([`references.0.url: ${https}`]);
    expect(broken('personality', ['references.0.cite', 'A <a href="x">link</a>'])).toEqual([
      'references.0.cite: Plain text only, with no HTML tags.',
    ]);
    expect(broken('personality', ['references.0.cite', ' '])).toEqual(['references.0.cite: Write something here.']);
    expect(broken('personality', ['references.0.rel', 'follow'])[0]).toMatch(/^references\.0: /);
    expect(
      broken('personality', ['references', Array.from({ length: 31 }, () => ({ cite: 'X.', url: '' }))])[0],
    ).toMatch(/^references: /);
  });
});

describe('the credit and the norms', () => {
  it('are optional: four of the five tests have neither', () => {
    for (const key of ['values-why', 'strengths-career', 'archetype-shadow', 'brand-perception'] as const) {
      expect(parsed(FIXTURES[key]).norms).toBeUndefined();
      expect(parsed(FIXTURES[key]).attribution).toBeUndefined();
    }
    expect(broken('personality', ['norms', REMOVE], ['attribution', REMOVE])).toEqual([]);
  });

  it('keep the norm sample, its groups and a table per group and scale', () => {
    const norms = parsed(personality).norms!;
    expect(norms.sample).toMatchObject({ name: 'Synthetic norm sample', size: 1000 });
    expect(norms.groups.map((g) => g.key)).toEqual(['f-18-34', 'm-18-34']);
    expect(norms.scales.map((s) => [s.scale, s.tables.map((t) => t.group ?? 'everyone')])).toEqual([
      ['fixture-sky', ['everyone', 'f-18-34', 'm-18-34']],
      ['fixture-cloud', ['everyone']],
    ]);
  });

  it('wants a credit in plain text with http(s) links', () => {
    expect(broken('personality', ['attribution.urls', ['ftp://example.com/x']])).toEqual([
      'attribution.urls.0: A link is an http(s) address.',
    ]);
    expect(broken('personality', ['attribution.text', REMOVE])[0]).toMatch(/^attribution\.text: /);
  });

  it('wants a described sample, known groups, each scale and each group’s table once', () => {
    expect(broken('personality', ['norms.sample.size', 0])[0]).toMatch(/^norms\.sample\.size: /);
    expect(broken('personality', ['norms.sample.licence', REMOVE])[0]).toMatch(/^norms\.sample\.licence: /);
    expect(broken('personality', ['norms.scales.0.tables.1.group', 'x-99'])).toEqual([
      'norms.scales.0.tables.1.group: No group "x-99".',
    ]);
    expect(broken('personality', ['norms.scales.0.tables.2.group', 'f-18-34'])).toEqual([
      'norms.scales.0.tables.2: Group "f-18-34" has two tables.',
    ]);
    expect(broken('personality', ['norms.scales.0.tables.1.group', REMOVE])).toEqual([
      'norms.scales.0.tables.1: Two tables for everyone.',
    ]);
    expect(broken('personality', ['norms.scales.1.scale', 'fixture-sky'])).toEqual([
      'norms.scales.1.scale: The scale "fixture-sky" is normed twice.',
    ]);
    expect(broken('personality', ['norms.groups.1.key', 'f-18-34'])).toContain(
      'norms.groups.1.key: The key "f-18-34" is used twice.',
    );
  });

  it('wants each table’s means going up on the scale, its percentiles 0 to 100 and never falling', () => {
    const points = 'norms.scales.1.tables.0.points';
    expect(broken('personality', [`${points}.1.mean`, 1])).toEqual([`${points}.1.mean: The means go up, each once.`]);
    expect(broken('personality', [`${points}.2.percentile`, 10])).toEqual([
      `${points}.2.percentile: A higher mean never has a lower percentile.`,
    ]);
    expect(broken('personality', [`${points}.3.percentile`, 101])).toEqual([
      `${points}.3.percentile: A percentile is 0 to 100.`,
    ]);
    expect(broken('personality', [`${points}.0.mean`, 0.5])).toEqual([`${points}.0.mean: A mean lies on the scale.`]);
    expect(broken('personality', [points, [{ mean: 1, percentile: 0 }]])).toEqual([
      `${points}: A table has at least two points.`,
    ]);
  });

  it('norms only a dimension or a domain that a Likert part scores', () => {
    expect(broken('personality', ['norms.scales.1.scale', 'fixture-fog'])).toEqual([
      'norms.scales.1.scale: "fixture-fog" isn’t a dimension or domain a Likert part scores.',
    ]);
  });
});

describe('the report key (#621)', () => {
  it('is optional, kept as seeded, and never shown to a person taking the test', () => {
    const test = parsed(personality);
    expect(test.report?.stability).toBe('fixture-sea');
    expect(test.report?.echoes?.length).toBeGreaterThan(0);
    expect(parsed(valuesWhy).report).toBeUndefined();
    const seen = JSON.stringify(publicInstrumentV2(test));
    expect(seen).not.toContain('"report"');
    expect(seen).not.toContain('Synthetic figure');
    expect(seen).not.toContain('"lens"');
  });

  it('refuses names that aren’t the test’s dimensions or domains, and a shape it doesn’t know', () => {
    expect(broken('personality', ['report.stability', 'nowhere'])).toEqual(['report.stability: No domain "nowhere".']);
    expect(broken('personality', ['report.lens.anchors.Ni.0.facet', 'nowhere'])).toEqual([
      'report.lens.anchors.Ni.0.facet: No dimension "nowhere".',
    ]);
    expect(broken('personality', ['report.lens.sources.EI', { domain: 'fixture-cloud' }])).toEqual([
      'report.lens.sources.EI.domain: No domain "fixture-cloud".',
    ]);
    expect(broken('personality', ['report.colour', 'blue'])[0]).toMatch(/^report: /);
    expect(broken('personality', ['report.lines', [{ key: 'domain sky', text: 'x' }]])[0]).toMatch(
      /^report\.lines\.0\.key: /,
    );
    expect(broken('personality', ['report.lines', [{ key: 'a', text: '<b>x</b>' }]])).toEqual([
      'report.lines.0.text: Plain text only, with no HTML tags.',
    ]);
  });
});
