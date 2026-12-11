import { describe, expect, it } from 'vitest';
import { type PublicInstrumentV2, parseInstrumentV2, publicInstrumentV2 } from './instrument-v2';
import { PER_PAGE, askedCount, pageOfKey, pagesV2, questionWords, splitEvenly } from './pages-v2';
import { SAMPLE_PUBLIC_TEST } from './sample-test-v2';

/** A made-up test with big parts: 60 statements at basic and 8 more at advanced, 8 groups, 14 sliders. */
function bigTest(): PublicInstrumentV2 {
  const checked = parseInstrumentV2({
    schema: 2,
    key: 'strengths-career',
    version: 1,
    title: 'A big made-up test',
    intro: 'Synthetic.',
    dimensions: ['a', 'b', 'c'].map((key) => ({ key, name: key, description: 'Synthetic.' })),
    parts: [
      {
        key: 'many',
        kind: 'likert',
        level: 'basic',
        title: 'Many statements',
        scale: {
          min: 1,
          max: 5,
          anchors: [
            { point: 1, label: 'No' },
            { point: 5, label: 'Yes' },
          ],
        },
        items: Array.from({ length: 68 }, (_, i) => ({
          key: `m${String(i + 1)}`,
          level: i < 60 ? 'basic' : 'advanced',
          text: `Synthetic statement ${String(i + 1)}, long enough to be cut short when it is named in a list of what is left.`,
          dimension: 'a',
        })),
      },
      {
        key: 'groups',
        kind: 'forced-choice',
        level: 'advanced',
        labels: { most: 'Most', least: 'Least' },
        blocks: Array.from({ length: 8 }, (_, i) => ({
          key: `g${String(i + 1)}`,
          statements: ['a', 'b', 'c'].map((d) => ({
            key: `g${String(i + 1)}${d}`,
            text: `Synthetic ${d}.`,
            dimension: d,
          })),
        })),
      },
      {
        key: 'poles',
        kind: 'sliders',
        level: 'advanced',
        title: 'Poles',
        scale: {
          min: -3,
          max: 3,
          anchors: [
            { point: -3, label: 'Left' },
            { point: 3, label: 'Right' },
          ],
        },
        items: Array.from({ length: 14 }, (_, i) => ({
          key: `p${String(i + 1)}`,
          left: { label: `Left ${String(i + 1)}` },
          right: { label: `Right ${String(i + 1)}` },
        })),
      },
    ],
  });
  if (!checked.ok) throw new Error(checked.problems.join('; '));
  return publicInstrumentV2(checked.instrument);
}

describe('splitEvenly (#617)', () => {
  it('splits a big part into pages of about the same size, none over the most', () => {
    expect(splitEvenly(30, 25)).toEqual([
      { from: 0, to: 15 },
      { from: 15, to: 30 },
    ]);
    expect(splitEvenly(120, 25).map((page) => page.to - page.from)).toEqual([24, 24, 24, 24, 24]);
    expect(splitEvenly(61, 25).map((page) => page.to - page.from)).toEqual([21, 20, 20]);
    expect(splitEvenly(25, 25)).toEqual([{ from: 0, to: 25 }]);
  });

  it('keeps one empty page for nothing, and a page per question when the most is under one', () => {
    expect(splitEvenly(0, 25)).toEqual([{ from: 0, to: 0 }]);
    expect(splitEvenly(2, 0)).toEqual([
      { from: 0, to: 1 },
      { from: 1, to: 2 },
    ]);
  });
});

describe('pagesV2 (#617)', () => {
  it('gives a short part one page, and a part over the most several, at each level', () => {
    const test = bigTest();
    const basic = pagesV2(test, 'basic');
    expect(basic.map((page) => [page.part.key, page.from, page.to, page.page, page.pages])).toEqual([
      ['many', 0, 20, 0, 3],
      ['many', 20, 40, 1, 3],
      ['many', 40, 60, 2, 3],
    ]);
    expect(basic.every((page) => page.parts === 1 && page.partIndex === 0)).toBe(true);
    const advanced = pagesV2(test, 'advanced');
    expect(advanced.map((page) => [page.part.key, page.to - page.from])).toEqual([
      ['many', 23],
      ['many', 23],
      ['many', 22],
      ['groups', 4],
      ['groups', 4],
      ['poles', 7],
      ['poles', 7],
    ]);
    expect(advanced.map((page) => page.partIndex)).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect(askedCount(test.parts[0] as never, 'advanced')).toBe(68);
    expect(PER_PAGE.likert).toBe(25);
  });

  it('never splits cards, choices, written prompts or a gated section', () => {
    const pages = pagesV2(SAMPLE_PUBLIC_TEST, 'advanced');
    expect(pages.map((page) => [page.part.key, page.pages])).toEqual([
      ['values', 1],
      ['life', 1],
      ['words', 1],
      ['most-least', 1],
      ['value-cards', 1],
      ['why', 1],
      ['lifestyle', 1],
      ['unlived', 1],
    ]);
  });
});

describe('pageOfKey (#617)', () => {
  it('finds the page a statement is on, so a take opens where it stopped', () => {
    const test = bigTest();
    const basic = pagesV2(test, 'basic');
    expect(pageOfKey(basic, test, 'basic', 'm1')).toBe(0);
    expect(pageOfKey(basic, test, 'basic', 'm20')).toBe(0);
    expect(pageOfKey(basic, test, 'basic', 'm21')).toBe(1);
    expect(pageOfKey(basic, test, 'basic', 'm60')).toBe(2);
    const advanced = pagesV2(test, 'advanced');
    // At advanced the statements are split again over the 68 asked.
    expect(pageOfKey(advanced, test, 'advanced', 'm24')).toBe(1);
    expect(pageOfKey(advanced, test, 'advanced', 'g5')).toBe(4);
    expect(pageOfKey(advanced, test, 'advanced', 'p14')).toBe(6);
  });

  it('gives the last page when everything is answered, and the first for a key it doesn’t know', () => {
    const test = bigTest();
    const pages = pagesV2(test, 'advanced');
    expect(pageOfKey(pages, test, 'advanced', null)).toBe(pages.length - 1);
    expect(pageOfKey(pages, test, 'advanced', 'nope')).toBe(0);
    expect(pageOfKey([], test, 'advanced', null)).toBe(0);
  });

  it('finds a ranking on its cards’ page, and a gated section’s opt-in, mood and questions on its own', () => {
    const pages = pagesV2(SAMPLE_PUBLIC_TEST, 'advanced');
    const at = (key: string) => pages[pageOfKey(pages, SAMPLE_PUBLIC_TEST, 'advanced', key)]?.part.key;
    expect(at('value-cards')).toBe('value-cards');
    expect(at('unlived')).toBe('unlived');
    expect(at('mood-before')).toBe('unlived');
    expect(at('road-1')).toBe('unlived');
    expect(at('mood-after')).toBe('unlived');
    expect(at('why-2')).toBe('why');
  });
});

describe('questionWords (#617)', () => {
  it('names each kind of question by what a person sees', () => {
    const words = (key: string) => questionWords(SAMPLE_PUBLIC_TEST, 'advanced', key);
    expect(words('v02')).toBe('2. Sample: I like to set myself hard goals.');
    expect(words('fc1')).toBe('Group 1 of “Most and least like you”');
    expect(words('c-calm')).toBe('Card “Calm”');
    expect(words('value-cards')).toBe('Rank your top cards in “Sort your value cards”');
    expect(words('sl-pace')).toBe('A calm pace or A fast pace');
    expect(words('w-now')).toBe('Sample: which words describe you today? Choose up to two.');
    expect(words('why-1')).toBe('Sample: what would you do with a free year?');
    expect(words('unlived')).toBe('Open or skip “The life you haven’t lived (optional)”');
    expect(words('mood-after')).toBe('And how are you feeling now?');
    expect(words('nope')).toBeNull();
  });

  it('cuts a long statement short at a word', () => {
    const named = questionWords(bigTest(), 'basic', 'm7') ?? '';
    expect(named.length).toBeLessThanOrEqual(91);
    expect(named).toMatch(/^7\. Synthetic statement 7, .*…$/);
    expect(named).not.toMatch(/\s…$/);
  });
});
