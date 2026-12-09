import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ANSWER_V2_PROBLEMS,
  type AnswersV2,
  type GatedPart,
  type PartOf,
  answerV2Problem,
  gateDeclined,
  isAnswerV2Problem,
  isDoneV2,
  levelKeysV2,
  locateKey,
  needsSupport,
  onScale,
  partsAt,
  pileCapacity,
  progressV2,
  rankableCards,
} from './answers-v2';
import { levelKeys, parseInstrumentV2, publicInstrumentV2 } from './instrument-v2';
import { SAMPLE_PUBLIC_TEST as TEST } from './sample-test-v2';

const FIXTURES = path.join(__dirname, '..', '..', '..', '..', 'test', 'fixtures', 'brand-seed-v2', 'instruments');

const problem = (
  answers: AnswersV2,
  key: string,
  value: Parameters<typeof answerV2Problem>[4],
  level = 'basic' as const,
) => answerV2Problem(TEST, level, answers, key, value);
const advanced = (answers: AnswersV2, key: string, value: Parameters<typeof answerV2Problem>[4]) =>
  answerV2Problem(TEST, 'advanced', answers, key, value);

const GATED = TEST.parts.find((p): p is GatedPart => p.kind === 'gated');
if (!GATED) throw new Error('the sample has a gated section');
const CARDS = TEST.parts.find((p): p is PartOf<'cards'> => p.kind === 'cards');
if (!CARDS) throw new Error('the sample has cards');
const OPEN = { optIn: true, adult: true, confirmed: ['ok-optional', 'ok-not-therapy'] };

describe('levelKeysV2 (#617)', () => {
  it('is the contract’s levelKeys for every synthetic test, read from what a person sees', () => {
    for (const file of readdirSync(FIXTURES)) {
      const checked = parseInstrumentV2(JSON.parse(readFileSync(path.join(FIXTURES, file), 'utf8')));
      if (!checked.ok) throw new Error(checked.problems.join('\n'));
      const seen = publicInstrumentV2(checked.instrument);
      for (const level of ['basic', 'advanced'] as const)
        expect(levelKeysV2(seen, level)).toEqual(levelKeys(checked.instrument, level));
    }
  });

  it('asks basic first, and advanced adds the rest in order', () => {
    const basic = levelKeysV2(TEST, 'basic');
    expect(basic).toContain('value-cards');
    expect(basic).not.toContain('v04');
    expect(levelKeysV2(TEST, 'advanced').filter((k) => basic.includes(k))).toEqual(basic);
  });
});

describe('locateKey', () => {
  it('finds an item, a ranking, a gated section and its mood checks, and none of a key the test hasn’t', () => {
    expect(locateKey(TEST, 'v01')).toMatchObject({ role: 'item', part: { key: 'values' }, gated: null });
    expect(locateKey(TEST, 'value-cards')).toMatchObject({ role: 'rank' });
    expect(locateKey(TEST, 'unlived')).toMatchObject({ role: 'gate' });
    expect(locateKey(TEST, 'mood-after')).toMatchObject({ role: 'mood-after' });
    expect(locateKey(TEST, 'road-1')).toMatchObject({ role: 'item', gated: { key: 'unlived' } });
    expect(locateKey(TEST, 'nope')).toBeNull();
  });
});

describe('answerV2Problem: each kind', () => {
  it('takes a Likert point and refuses one off the scale, half a point or the wrong level', () => {
    expect(problem({}, 'v01', 6)).toBeNull();
    expect(problem({}, 'v01', 7)).toBe('not_on_scale');
    expect(problem({}, 'v01', 2.5)).toBe('not_on_scale');
    expect(problem({}, 'v01', 'unknown')).toBe('not_on_scale');
    expect(problem({}, 'v04', 3)).toBe('not_this_level');
    expect(advanced({}, 'v04', 3)).toBeNull();
    expect(problem({}, 'nope', 3)).toBe('unknown_item');
  });

  it('takes a column at a time and can’t say, where the part has them', () => {
    expect(problem({}, 'l-work', { now: 3 })).toBeNull();
    expect(problem({}, 'l-work', { now: 3, later: 'unknown' })).toBeNull();
    expect(problem({}, 'l-work', { soon: 3 })).toBe('bad_shape');
    expect(problem({}, 'l-work', {})).toBe('bad_shape');
    expect(problem({}, 'l-work', 3)).toBe('bad_shape');
    expect(problem({}, 'l-work', { now: 8 })).toBe('not_on_scale');
  });

  it('takes up to pick.max distinct options of the question', () => {
    expect(problem({}, 'w-now', ['bold', 'warm'])).toBeNull();
    expect(problem({}, 'w-now', ['bold', 'warm', 'steady'])).toBe('too_many_options');
    expect(problem({}, 'w-now', ['loud'])).toBe('not_an_option');
    expect(problem({}, 'w-now', ['bold', 'bold'])).toBe('repeated_option');
    expect(problem({}, 'w-now', [])).toBe('no_option');
    expect(problem({}, 'w-now', 'bold')).toBe('not_an_option');
  });

  it('takes most and least, never the same statement, never another block’s', () => {
    expect(problem({}, 'fc1', { most: 'fc1-a' })).toBeNull();
    expect(problem({}, 'fc1', { most: 'fc1-a', least: 'fc1-b' })).toBeNull();
    expect(problem({}, 'fc1', { most: 'fc1-a', least: 'fc1-a' })).toBe('same_most_least');
    expect(problem({}, 'fc1', { most: 'fc2-a' })).toBe('not_an_option');
    expect(problem({}, 'fc1', { best: 'fc1-a' })).toBe('bad_shape');
    expect(problem({}, 'fc1', {})).toBe('bad_shape');
  });

  it('sorts a card into a pile that has room', () => {
    expect(problem({}, 'c-family', 'very')).toBeNull();
    expect(problem({}, 'c-family', 'maybe')).toBe('not_an_option');
    expect(pileCapacity(CARDS, 'basic', 'very')).toBe(2);
    expect(problem({ 'c-mastery': 'very', 'c-calm': 'very' }, 'c-family', 'very')).toBe('pile_full');
    expect(problem({ 'c-mastery': 'very', 'c-family': 'very' }, 'c-family', 'very')).toBeNull();
    expect(advanced({ 'c-mastery': 'very', 'c-calm': 'very' }, 'c-family', 'very')).toBeNull();
  });

  it('ranks cards from the ranked piles, up to the level’s count, with notes only where asked', () => {
    const sorted = { 'c-family': 'very', 'c-mastery': 'some', 'c-calm': 'not', 'c-adventure': 'very' };
    expect(problem(sorted, 'value-cards', { order: ['c-family', 'c-mastery'] })).toBeNull();
    expect(problem(sorted, 'value-cards', { order: ['c-calm'] })).toBe('not_ranked_pile');
    expect(problem(sorted, 'value-cards', { order: ['c-family', 'c-mastery', 'c-adventure'] })).toBe('too_many_ranked');
    expect(problem(sorted, 'value-cards', { order: ['c-family', 'c-family'] })).toBe('repeated_option');
    expect(problem(sorted, 'value-cards', { order: [] })).toBe('no_option');
    expect(problem(sorted, 'value-cards', { order: ['c-family'], notes: { 'c-family': 'Hi' } })).toBe('bad_shape');
    expect(advanced(sorted, 'value-cards', { order: ['c-family'], notes: { 'c-family': 'Hi' } })).toBeNull();
    expect(advanced(sorted, 'value-cards', { order: ['c-family'], notes: { 'c-mastery': 'Hi' } })).toBe(
      'not_an_option',
    );
    expect(advanced(sorted, 'value-cards', { order: ['c-family'], notes: { 'c-family': ' ' } })).toBe('blank');
    expect(advanced(sorted, 'value-cards', { order: ['c-family'], notes: { 'c-family': 'x'.repeat(241) } })).toBe(
      'too_long',
    );
    expect(rankableCards(CARDS, 'basic', sorted)).toEqual(['c-family', 'c-mastery', 'c-adventure']);
  });

  it('takes a slider’s value on its scale and its importance', () => {
    expect(advanced({}, 'sl-pace', { value: -3, importance: 5 })).toBeNull();
    expect(advanced({}, 'sl-pace', { value: 0 })).toBeNull();
    expect(advanced({}, 'sl-pace', { value: 4 })).toBe('not_on_scale');
    expect(advanced({}, 'sl-pace', { value: 1, importance: 6 })).toBe('not_on_scale');
    expect(advanced({}, 'sl-pace', { importance: 2 })).toBe('bad_shape');
    expect(problem({}, 'sl-pace', { value: 1 })).toBe('not_this_level');
  });

  it('takes a written answer within its length, or a skip where skippable', () => {
    expect(problem({}, 'why-1', { text: 'Travel.' })).toBeNull();
    expect(problem({}, 'why-1', { skipped: true })).toBeNull();
    expect(problem({}, 'why-1', { text: '  ' })).toBe('blank');
    expect(problem({}, 'why-1', { text: 'x'.repeat(2001) })).toBe('too_long');
    expect(problem({}, 'why-1', { text: 5 })).toBe('not_text');
    expect(problem({}, 'why-1', 'Travel.')).toBe('bad_shape');
    expect(advanced({}, 'why-2', { text: 'x'.repeat(201) })).toBe('too_long');
  });

  it('opens a gated section only with every confirmation, then the mood before, then the rest', () => {
    expect(advanced({}, 'road-1', { text: 'Mine.' })).toBe('gate_closed');
    expect(advanced({}, 'mood-before', 3)).toBe('gate_closed');
    expect(advanced({}, 'unlived', { optIn: true, adult: true, confirmed: ['ok-optional'] })).toBe('gate_unconfirmed');
    expect(advanced({}, 'unlived', { optIn: true, confirmed: OPEN.confirmed })).toBe('gate_unconfirmed');
    expect(advanced({}, 'unlived', OPEN)).toBeNull();
    expect(advanced({ unlived: OPEN }, 'mood-after', 3)).toBe('gate_closed');
    expect(advanced({ unlived: OPEN }, 'mood-before', 9)).toBe('not_on_scale');
    expect(advanced({ unlived: OPEN }, 'mood-before', 3)).toBeNull();
    expect(advanced({ unlived: OPEN, 'mood-before': 3 }, 'road-1', { text: 'Mine.' })).toBeNull();
    expect(advanced({ unlived: OPEN, 'mood-before': 3, 'road-1': { text: 'x' } }, 'unlived', { optIn: false })).toBe(
      'gate_has_answers',
    );
    expect(advanced({ unlived: OPEN }, 'unlived', { optIn: false })).toBeNull();
  });
});

describe('isDoneV2 and progressV2', () => {
  it('counts a Likert item with every column, a choice’s least pick, a block with both, an optional choice left empty', () => {
    expect(isDoneV2(TEST, 'basic', { 'l-work': { now: 3 } }, 'l-work')).toBe(false);
    expect(isDoneV2(TEST, 'basic', { 'l-work': { now: 3, later: 4 } }, 'l-work')).toBe(true);
    expect(isDoneV2(TEST, 'basic', {}, 'w-maybe')).toBe(true);
    expect(isDoneV2(TEST, 'basic', {}, 'w-now')).toBe(false);
    expect(isDoneV2(TEST, 'basic', { fc1: { most: 'fc1-a' } }, 'fc1')).toBe(false);
    expect(isDoneV2(TEST, 'basic', { 'why-1': { skipped: true } }, 'why-1')).toBe(true);
  });

  it('counts a ranking of as many as the piles hold, and a slider with its importance', () => {
    expect(isDoneV2(TEST, 'basic', {}, 'value-cards')).toBe(true);
    const sorted = { 'c-family': 'very', 'c-mastery': 'some' };
    expect(isDoneV2(TEST, 'basic', sorted, 'value-cards')).toBe(false);
    expect(
      isDoneV2(TEST, 'basic', { ...sorted, 'value-cards': { order: ['c-family', 'c-mastery'] } }, 'value-cards'),
    ).toBe(true);
    expect(isDoneV2(TEST, 'advanced', { 'sl-pace': { value: 1 } }, 'sl-pace')).toBe(false);
    expect(isDoneV2(TEST, 'advanced', { 'sl-pace': { value: 1, importance: 2 } }, 'sl-pace')).toBe(true);
  });

  it('counts a gated section left as done, moods included', () => {
    const left = { unlived: { optIn: false } };
    expect(gateDeclined(GATED, left)).toBe(true);
    for (const key of ['unlived', 'mood-before', 'road-1', 'mood-after'])
      expect(isDoneV2(TEST, 'advanced', left, key)).toBe(true);
  });

  it('says how far a take is and the first question left', () => {
    const start = progressV2(TEST, 'basic', {});
    expect(start).toMatchObject({ done: 2, total: 14, complete: false, next: 'v01' });
    expect(progressV2(TEST, 'basic', { v01: 1, v02: 2, v03: 3 }).next).toBe('l-work');
  });
});

describe('needsSupport', () => {
  it('asks for the support card at or below the low mark, or after a fall of two', () => {
    expect(needsSupport(GATED, { 'mood-before': 4, 'mood-after': 2 })).toBe(true);
    expect(needsSupport(GATED, { 'mood-before': 5, 'mood-after': 3 })).toBe(true);
    expect(needsSupport(GATED, { 'mood-before': 4, 'mood-after': 3 })).toBe(false);
    expect(needsSupport(GATED, { 'mood-before': 1 })).toBe(false);
  });
});

describe('the rest', () => {
  it('knows its codes, each with calm words', () => {
    expect(isAnswerV2Problem('pile_full')).toBe(true);
    expect(isAnswerV2Problem('nope')).toBe(false);
    for (const message of Object.values(ANSWER_V2_PROBLEMS)) expect(message).toMatch(/^[A-Z].*\.$/);
  });

  it('reads a scale and lists the parts asked at a level', () => {
    expect(onScale(0, { min: -3, max: 3 })).toBe(true);
    expect(onScale('unknown', { min: 1, max: 5 }, true)).toBe(true);
    expect(partsAt(TEST, 'basic').map((p) => p.part.key)).toEqual([
      'values',
      'life',
      'words',
      'most-least',
      'value-cards',
      'why',
    ]);
    expect(partsAt(TEST, 'advanced').map((p) => p.part.key)).toContain('unlived');
  });
});
