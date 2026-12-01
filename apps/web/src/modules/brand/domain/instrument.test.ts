import { describe, expect, it } from 'vitest';
import archetypesFixture from '@test/fixtures/brand-seed/instruments/archetypes.json';
import professionalFixture from '@test/fixtures/brand-seed/instruments/professional.json';
import {
  ARCHETYPES_KEY,
  DEFAULT_MAX_LENGTH,
  INSTRUMENT_KEYS,
  INSTRUMENT_KEY_PATTERN,
  INSTRUMENT_KINDS,
  ITEM_KEY_PATTERN,
  type Instrument,
  instrumentSchema,
  parseInstrument,
  publicInstrument,
} from './instrument';

/** A small Likert inventory in the contract's shape; `over` replaces top-level fields. */
function likert(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    key: 'archetypes',
    version: 1,
    kind: 'likert',
    title: 'Fixture inventory',
    intro: 'Answer as you are.',
    scale: { min: 1, max: 5, labels: ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'] },
    dimensions: [
      { key: 'sage', name: 'The Sage', description: 'Seeks the truth.' },
      { key: 'hero', name: 'The Hero', description: 'Proves worth.' },
    ],
    items: [
      { key: 'a01', text: 'I look things up.', dimension: 'sage', reverse: false },
      { key: 'a02', text: 'I avoid reading.', dimension: 'sage', reverse: true },
      { key: 'a03', text: 'I like a challenge.', dimension: 'hero' },
    ],
    ...over,
  };
}

/** A small questionnaire in the contract's shape. */
function questionnaire(items: unknown[]): Record<string, unknown> {
  return { key: 'professional', version: 2, kind: 'questionnaire', title: 'Your work', intro: 'About you.', items };
}

/** The problems a definition has, or [] when it passes. */
function problems(json: unknown): string[] {
  const result = parseInstrument(json);
  return result.ok ? [] : result.problems;
}

describe('the instruments', () => {
  it('are the four tests, with their kinds', () => {
    expect(INSTRUMENT_KEYS).toEqual(['archetypes', 'big-five', 'values', 'professional']);
    expect(INSTRUMENT_KINDS).toEqual({
      archetypes: 'likert',
      'big-five': 'likert',
      values: 'likert',
      professional: 'questionnaire',
    });
    expect(ARCHETYPES_KEY).toBe('archetypes');
    for (const key of INSTRUMENT_KEYS) expect(key).toMatch(INSTRUMENT_KEY_PATTERN);
  });

  it('take keys of 1 to 40 lower-case characters', () => {
    expect('big-five').toMatch(INSTRUMENT_KEY_PATTERN);
    expect('Big-Five').not.toMatch(INSTRUMENT_KEY_PATTERN);
    expect('-five').not.toMatch(INSTRUMENT_KEY_PATTERN);
    expect('a'.repeat(41)).not.toMatch(INSTRUMENT_KEY_PATTERN);
    expect('a01_x').toMatch(ITEM_KEY_PATTERN);
    expect('a01_x').not.toMatch(INSTRUMENT_KEY_PATTERN);
    expect('a 1').not.toMatch(ITEM_KEY_PATTERN);
  });
});

describe('parseInstrument: a Likert inventory', () => {
  it('passes the contract’s shape and fills in reverse', () => {
    const result = parseInstrument(likert());
    expect(result.ok).toBe(true);
    const instrument = (result as { instrument: Instrument }).instrument;
    expect(instrument.kind).toBe('likert');
    if (instrument.kind !== 'likert') return;
    expect(instrument.items.map((item) => item.reverse)).toEqual([false, true, false]);
  });

  it('passes the synthetic fixture seed’s inventory', () => {
    expect(problems(archetypesFixture)).toEqual([]);
  });

  it('refuses a bad key or version', () => {
    expect(problems(likert({ key: 'Archetypes' }))[0]).toMatch(/^key: /);
    expect(problems(likert({ version: 0 }))[0]).toMatch(/^version: /);
    expect(problems(likert({ version: 1.5 }))[0]).toMatch(/^version: /);
  });

  it('refuses a scale whose max isn’t above its min, or whose labels don’t match its points', () => {
    expect(problems(likert({ scale: { min: 3, max: 3, labels: ['x'] } }))).toEqual([
      'scale.max: max must be above min.',
    ]);
    expect(problems(likert({ scale: { min: 1, max: 5, labels: ['a', 'b'] } }))).toEqual([
      'scale.labels: One label for each point of the scale.',
    ]);
    expect(problems(likert({ scale: { min: -1, max: 5, labels: [] } }))[0]).toMatch(/^scale\.min: /);
    expect(problems(likert({ scale: { min: 1, max: 11, labels: [] } }))[0]).toMatch(/^scale\.max: /);
  });

  it('refuses a dimension or an item listed twice', () => {
    const base = likert();
    const dimensions = [...(base.dimensions as object[]), { key: 'sage', name: 'Again', description: 'Again.' }];
    expect(problems(likert({ dimensions }))).toContain('dimensions.2.key: The key "sage" is used twice.');
    const items = [...(base.items as object[]), { key: 'a01', text: 'Again.', dimension: 'hero' }];
    expect(problems(likert({ items }))).toContain('items.3.key: The key "a01" is used twice.');
  });

  it('refuses an item of a dimension that isn’t listed, and a dimension no item measures', () => {
    const items = [{ key: 'a01', text: 'I look things up.', dimension: 'jester' }];
    expect(problems(likert({ items }))).toEqual([
      'items.0.dimension: No dimension "jester".',
      'dimensions.0: No item measures "sage".',
      'dimensions.1: No item measures "hero".',
    ]);
  });

  it('refuses a field the contract doesn’t have, such as a misspelt reverse', () => {
    const items = [{ key: 'a01', text: 'I look things up.', dimension: 'sage', revers: true }];
    expect(problems(likert({ items, dimensions: [{ key: 'sage', name: 'S', description: 'D' }] }))[0]).toMatch(
      /^items\.0: /,
    );
    expect(problems(likert({ notes: 'private' })).length).toBe(1);
  });

  it('refuses an empty inventory, blank text and text over its limit', () => {
    expect(problems(likert({ items: [] }))[0]).toMatch(/^items: /);
    expect(problems(likert({ dimensions: [] }))[0]).toMatch(/^dimensions: /);
    expect(problems(likert({ title: ' ' }))).toEqual(['title: Write something here.']);
    expect(problems(likert({ title: 'x'.repeat(201) }))).toEqual(['title: At most 200 characters.']);
  });

  it('refuses an unknown kind or something that isn’t an object', () => {
    expect(problems(likert({ kind: 'forced-choice' })).length).toBe(1);
    expect(problems(null).length).toBe(1);
    expect(problems([likert()]).length).toBe(1);
  });
});

describe('parseInstrument: a questionnaire', () => {
  it('passes the contract’s shape and fills in required and each text item’s maxLength', () => {
    const result = parseInstrument(
      questionnaire([
        { key: 'role', text: 'Your role?', type: 'text' },
        { key: 'story', text: 'Your story?', type: 'longtext', required: false },
        { key: 'bio', text: 'A bio?', type: 'text', maxLength: 160 },
        { key: 'stage', text: 'Your stage?', type: 'choice', options: ['Early', 'Mid', 'Senior'] },
        { key: 'skills', text: 'Your skills?', type: 'multichoice', options: ['Writing', 'Design'] },
        { key: 'years', text: 'Years of work?', type: 'number' },
      ]),
    );
    expect(result.ok).toBe(true);
    const instrument = (result as { instrument: Instrument }).instrument;
    if (instrument.kind !== 'questionnaire') throw new Error('expected a questionnaire');
    expect(instrument.items.map((item) => [item.key, item.required, item.maxLength])).toEqual([
      ['role', true, DEFAULT_MAX_LENGTH.text],
      ['story', false, DEFAULT_MAX_LENGTH.longtext],
      ['bio', true, 160],
      ['stage', true, undefined],
      ['skills', true, undefined],
      ['years', true, undefined],
    ]);
  });

  it('passes the synthetic fixture seed’s questionnaire', () => {
    expect(problems(professionalFixture)).toEqual([]);
  });

  it('refuses a choice without options, and options on any other item', () => {
    expect(problems(questionnaire([{ key: 'stage', text: 'Stage?', type: 'choice' }]))).toEqual([
      'items.0.options: A choice needs its options.',
    ]);
    expect(problems(questionnaire([{ key: 'role', text: 'Role?', type: 'text', options: ['a', 'b'] }]))).toEqual([
      'items.0.options: Only a choice has options.',
    ]);
  });

  it('refuses a repeated option, a single option and more than 30', () => {
    expect(
      problems(questionnaire([{ key: 'stage', text: 'Stage?', type: 'choice', options: ['Early', 'Early'] }])),
    ).toEqual(['items.0.options: Each option once.']);
    expect(problems(questionnaire([{ key: 's', text: 'S?', type: 'choice', options: ['Only'] }]))[0]).toMatch(
      /^items\.0\.options: /,
    );
    const many = Array.from({ length: 31 }, (_, i) => `Option ${i}`);
    expect(problems(questionnaire([{ key: 's', text: 'S?', type: 'multichoice', options: many }]))[0]).toMatch(
      /^items\.0\.options: /,
    );
  });

  it('refuses a maxLength on an item that isn’t text, or above 4,000', () => {
    expect(problems(questionnaire([{ key: 'years', text: 'Years?', type: 'number', maxLength: 3 }]))).toEqual([
      'items.0.maxLength: Only a text item has a maxLength.',
    ]);
    expect(problems(questionnaire([{ key: 'role', text: 'Role?', type: 'text', maxLength: 4001 }]))[0]).toMatch(
      /^items\.0\.maxLength: /,
    );
  });

  it('refuses an unknown type, an item listed twice and an empty questionnaire', () => {
    expect(problems(questionnaire([{ key: 'x', text: 'X?', type: 'date' }]))[0]).toMatch(/^items\.0\.type: /);
    expect(
      problems(
        questionnaire([
          { key: 'role', text: 'Role?', type: 'text' },
          { key: 'role', text: 'Role again?', type: 'text' },
        ]),
      ),
    ).toEqual(['items.1.key: The key "role" is used twice.']);
    expect(problems(questionnaire([]))[0]).toMatch(/^items: /);
  });

  it('refuses a Likert field on a questionnaire', () => {
    const json = { ...questionnaire([{ key: 'role', text: 'Role?', type: 'text' }]), scale: { min: 1, max: 2 } };
    expect(problems(json).length).toBe(1);
  });
});

describe('publicInstrument', () => {
  it('leaves out a Likert item’s scoring key', () => {
    const instrument = instrumentSchema.parse(likert());
    const shown = publicInstrument(instrument);
    expect(shown).toEqual({
      key: 'archetypes',
      version: 1,
      kind: 'likert',
      title: 'Fixture inventory',
      intro: 'Answer as you are.',
      scale: { min: 1, max: 5, labels: ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'] },
      dimensions: [
        { key: 'sage', name: 'The Sage', description: 'Seeks the truth.' },
        { key: 'hero', name: 'The Hero', description: 'Proves worth.' },
      ],
      items: [
        { key: 'a01', text: 'I look things up.' },
        { key: 'a02', text: 'I avoid reading.' },
        { key: 'a03', text: 'I like a challenge.' },
      ],
    });
    expect(JSON.stringify(shown)).not.toMatch(/reverse|"dimension"/);
  });

  it('shows a questionnaire whole, with only the fields an item has', () => {
    const instrument = instrumentSchema.parse(
      questionnaire([
        { key: 'role', text: 'Role?', type: 'text' },
        { key: 'stage', text: 'Stage?', type: 'choice', options: ['Early', 'Mid'], required: false },
      ]),
    );
    expect(publicInstrument(instrument)).toEqual({
      key: 'professional',
      version: 2,
      kind: 'questionnaire',
      title: 'Your work',
      intro: 'About you.',
      items: [
        { key: 'role', text: 'Role?', type: 'text', required: true, maxLength: 500 },
        { key: 'stage', text: 'Stage?', type: 'choice', required: false, options: ['Early', 'Mid'] },
      ],
    });
  });

  it('copies, so changing what is shown can’t change the definition', () => {
    const instrument = instrumentSchema.parse(likert());
    const shown = publicInstrument(instrument);
    if (shown.kind !== 'likert' || instrument.kind !== 'likert') throw new Error('expected a Likert inventory');
    shown.scale.labels.push('Extra');
    expect(instrument.scale.labels).toHaveLength(5);
  });
});
