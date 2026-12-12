import { describe, expect, it } from 'vitest';
import { scoreTestV2 } from '../application/score-v2';
import { type Level, TEST_KEYS, type TestKey } from './instrument-v2';
import {
  ECHOES_NOTE,
  GRIP_NOTE,
  REPORT_NOTE,
  type ReportBlock,
  type ReportV2,
  buildReportV2,
  PRESSURE_WORDS,
  SOFTENED_NOTE,
  lensCodeLabel,
  listed,
  ordinal,
  populationPhrase,
  shownPercentile,
} from './report-v2';
import type { RaterPool, RaterRound } from './raters-release';
import type { ResultInputV2 } from './results-v2';
import { sampleResultInputV2 } from './sample-results-v2';

/** The sample's report of `key` at `level`, with `change` made to its take first. */
function report(key: TestKey, level: Level, change: (input: ResultInputV2) => ResultInputV2 = (i) => i): ReportV2 {
  const input = change(sampleResultInputV2(key, level));
  return buildReportV2(input.instrument, scoreTestV2(input));
}

const section = (r: ReportV2, key: string) => r.sections.find((s) => s.key === key);
const blocks = (r: ReportV2): ReportBlock[] => r.sections.flatMap((s) => s.blocks);

/** Every sentence of a report that says something about the person, with what it rests on. */
function sentences(r: ReportV2): { text: string; basedOn: readonly string[] }[] {
  return blocks(r).flatMap((b) =>
    b.kind === 'text' ? [b] : b.kind === 'items' ? b.items.map((i) => ({ text: i.text, basedOn: i.basedOn })) : [],
  );
}

describe('the population comparison (#621)', () => {
  it('is phrased exactly, the sample rounded down to the thousand, never naming the dataset', () => {
    expect(populationPhrase(619_150)).toBe('compared with more than 619,000 people internationally who took this test');
    expect(populationPhrase(619_000)).toBe('compared with 619,000 people internationally who took this test');
    expect(populationPhrase(1_000)).toBe('compared with 1,000 people internationally who took this test');
    expect(populationPhrase(999)).toBe('compared with 999 people internationally who took this test');
    expect(populationPhrase(1_234_567)).toBe(
      'compared with more than 1,234,000 people internationally who took this test',
    );
    expect(populationPhrase(619_150, 'women aged 25 to 34')).toBe(
      'compared with more than 619,000 people internationally who took this test, among them only the group women aged 25 to 34',
    );
  });

  it('shows a percentile as a whole number from 1 to 99, and an ordinal in words', () => {
    expect(shownPercentile(0.1)).toBe(1);
    expect(shownPercentile(99.9)).toBe(99);
    expect(shownPercentile(72.4)).toBe(72);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '101st',
      '111th',
    ]);
    expect([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map(listed)).toEqual(['', 'a', 'a and b', 'a, b and c']);
  });
});

describe('every report (#621)', () => {
  const all = TEST_KEYS.flatMap((key) => (['basic', 'advanced'] as const).map((level) => ({ key, level })));

  it.each(all)('$key at $level ties every sentence to a score or the person’s words', ({ key, level }) => {
    const r = report(key, level);
    expect(r.test).toBe(key);
    expect(r.level).toBe(level);
    expect(r.lead).toContain(REPORT_NOTE);
    expect(r.sections.length).toBeGreaterThan(0);
    for (const s of sentences(r)) {
      expect(s.text.trim()).not.toBe('');
      expect(s.basedOn.length).toBeGreaterThan(0);
    }
  });

  it.each(all)('$key at $level says nothing clinical and nothing for hiring', ({ key, level }) => {
    const said = JSON.stringify(report(key, level).sections);
    expect(said).not.toMatch(
      /diagnos|disorder|depress|anxiety|patholog|illness|symptom|therap|psychiatr|hire you|hiring/i,
    );
  });

  it.each(all)('$key at $level never quotes a private written answer', ({ key, level }) => {
    expect(JSON.stringify(report(key, level))).not.toContain('Sample private words');
  });

  it.each(all)('$key at $level says what advanced adds only on basic', ({ key, level }) => {
    expect(section(report(key, level), 'advanced') !== undefined).toBe(level === 'basic');
  });
});

describe('the personality report', () => {
  it('compares each domain with the population, and gives its place among the person’s own', () => {
    const r = report('personality', 'basic');
    const scores = section(r, 'domains')?.blocks.find((b) => b.kind === 'scores');
    expect(scores?.kind === 'scores' && scores.population).toBe(populationPhrase(25_400));
    expect(scores?.kind === 'scores' && scores.rows.every((row) => row.percentile !== undefined && row.place)).toBe(
      true,
    );
    expect(scores?.kind === 'scores' && scores.rows[0]?.place).toMatch(/^\d+(st|nd|rd|th) of your 5 domains$/);
  });

  it('names the group compared with, and compares nothing without norms', () => {
    const input = sampleResultInputV2('personality', 'basic');
    const grouped = buildReportV2(input.instrument, scoreTestV2(input, { group: 'men-25-34' }));
    const scores = section(grouped, 'domains')?.blocks[0];
    expect(scores?.kind === 'scores' && scores.population).toContain('among them only the group men aged 25 to 34');
    const bare = report('personality', 'basic', (i) => {
      const { norms: _norms, ...instrument } = i.instrument;
      return { ...i, instrument };
    });
    const plain = section(bare, 'domains')?.blocks[0];
    expect(plain?.kind === 'scores' && plain.population).toBeNull();
    expect(plain?.kind === 'scores' && plain.rows.some((row) => row.percentile !== undefined)).toBe(false);
  });

  it('reads a line from the report key, else the scored dimension’s own description', () => {
    const r = report('personality', 'basic');
    const items = section(r, 'domains')?.blocks.find((b) => b.kind === 'items');
    const texts = items?.kind === 'items' ? items.items.map((i) => i.text) : [];
    expect(texts).toContain('Sample line: what a higher openness score says for your brand.');
    expect(texts).toContain("What the sample's conscientiousness domain describes.");
  });

  it('plays with echoes on basic: two figures and a character, under their note', () => {
    const echoes = section(report('personality', 'basic'), 'echoes')?.blocks[0];
    expect(echoes?.kind).toBe('echoes');
    if (echoes?.kind !== 'echoes') return;
    expect(echoes.lead).toContain('echoes the spirit of');
    expect(echoes.echoes.map((e) => e.name)).toEqual([
      'Sample myth figure',
      'Sample historical figure',
      'Sample film character',
    ]);
    expect(echoes.note).toBe(ECHOES_NOTE);
  });

  it('goes deep on advanced: facets, aspects, the lens, and the shadow sides closed until opened', () => {
    const r = report('personality', 'advanced');
    expect(r.sections.map((s) => s.key)).toEqual(
      expect.arrayContaining(['domains', 'facets', 'aspects', 'lens', 'shadow', 'strengths', 'overused']),
    );
    expect(section(r, 'shadow')?.collapsed).toBe(true);
    expect(section(r, 'facets')?.blocks).toHaveLength(5);
    const facetRows = section(r, 'facets')?.blocks[0];
    expect(facetRows?.kind === 'scores' && facetRows.rows[0]?.place).toMatch(/ of your 10 facets$/);
  });

  it('reads the stack, the four shadow sides and the grip when every letter is clear', () => {
    const pattern = [5, 5, 5, 1];
    const r = report('personality', 'advanced', (i) => ({
      ...i,
      answers: Object.fromEntries(Object.keys(i.answers).map((k, n) => [k, pattern[n % 4] ?? 3])),
    }));
    const stack = section(r, 'stack')?.blocks[0];
    expect(stack?.kind === 'items' && stack.items.map((i) => i.title)).toEqual([
      'Dominant: Extraverted Feeling',
      'Auxiliary: Introverted Intuition',
      'Tertiary: Extraverted Sensing',
      'Inferior: Introverted Thinking',
    ]);
    const shadow = section(r, 'shadow');
    expect(shadow?.collapsed).toBe(true);
    const sides = shadow?.blocks[1];
    expect(sides?.kind === 'items' && sides.items).toHaveLength(4);
    const grip = section(r, 'grip');
    expect(grip?.collapsed).toBe(true);
    expect(grip?.blocks.at(-1)).toEqual({ kind: 'note', text: GRIP_NOTE });
  });
});

describe('the values report', () => {
  it('quotes the words the person shared, and only those', () => {
    const words = section(report('values-why', 'basic'), 'words')?.blocks[0];
    expect(words).toEqual({
      kind: 'words',
      items: [
        {
          prompt: 'Sample: what you want to be known for.',
          text: 'Sample words: helping small teams ship work they are proud of.',
        },
      ],
    });
  });

  it('reads the unlived life only when the person opted in, as invitations, closed until opened', () => {
    const r = report('values-why', 'advanced');
    expect(section(r, 'unlived')?.collapsed).toBe(true);
    expect(JSON.stringify(section(r, 'unlived'))).toContain('Sample work');
    const declined = report('values-why', 'advanced', (i) => ({
      ...i,
      answers: { ...i.answers, unlived: { optIn: false } },
    }));
    expect(section(declined, 'unlived')).toBeUndefined();
  });

  it('says plainly that values are scored against the person’s own average, never as percentiles', () => {
    const top = section(report('values-why', 'basic'), 'top-values');
    expect(top?.blocks[0]).toEqual({
      kind: 'note',
      text: 'Each value is scored against your own average, so 50 is your usual: these are not percentiles.',
    });
  });
});

describe('the strengths and careers report', () => {
  it('lists careers by title with a fit band and why, as directions, not a verdict', () => {
    const careers = section(report('strengths-career', 'basic'), 'careers');
    const items = careers?.blocks[0];
    expect(items?.kind === 'items' && items.items.length).toBeGreaterThan(0);
    expect(items?.kind === 'items' && items.items.length).toBeLessThanOrEqual(5);
    expect(items?.kind === 'items' && items.items[0]?.title).toMatch(
      /^Sample career: .+: (Strong fit|Good fit|Worth exploring)$/,
    );
    expect(careers?.blocks.at(-1)).toMatchObject({ kind: 'note' });
  });

  it('leaves careers out without a career map, and the code out without interest letters', () => {
    const r = report('strengths-career', 'basic', (i) => ({
      ...i,
      instrument: { ...i.instrument, report: {} },
    }));
    expect(section(r, 'careers')).toBeUndefined();
    expect(section(r, 'code')).toBeUndefined();
    expect(section(r, 'strengths')).toBeDefined();
  });
});

describe('the archetype report', () => {
  it('reads the reflection only when the person opted in, closed until opened', () => {
    expect(section(report('archetype-shadow', 'advanced'), 'reflection')?.collapsed).toBe(true);
    const declined = report('archetype-shadow', 'advanced', (i) => ({
      ...i,
      answers: { ...i.answers, shadow: { optIn: false } },
    }));
    expect(section(declined, 'reflection')).toBeUndefined();
    expect(section(report('archetype-shadow', 'basic'), 'reflection')).toBeUndefined();
  });

  it('counts the archetypes it lists', () => {
    expect(section(report('archetype-shadow', 'basic'), 'scores')?.title).toBe('All 4, as you answered');
  });
});

describe('the perception report', () => {
  it('holds others’ view until the round is closed, and says why', () => {
    const others = section(report('brand-perception', 'advanced'), 'others');
    expect(others?.blocks[0]).toMatchObject({ kind: 'note' });
    expect(JSON.stringify(others)).toContain('close the round');
    expect(section(report('brand-perception', 'basic'), 'others')).toBeUndefined();
  });

  /** A closed round's pooled view of three raters, its word and item keys the sample test's own. */
  const POOL: RaterPool = {
    responses: 3,
    groupKey: 'circle',
    groups: ['work'],
    questions: [
      { key: 'circle', kind: 'choice', answered: 3, options: [{ key: 'work', count: 3 }], pooled: 0 },
      { key: 'closeness', kind: 'scale', answered: 3, mean: 4 },
      {
        key: 'words',
        kind: 'pick',
        answered: 3,
        options: [
          { key: 'clear', count: 3 },
          { key: 'kind', count: 2 },
          { key: 'bold', count: 1 },
        ],
      },
      {
        key: 'marks',
        kind: 'rate',
        items: [{ key: 'visible', rated: 3, unknown: 0, mean: 5.3, lowest: 4, highest: 7, groups: [] }],
      },
      { key: 'moment', kind: 'text', comments: ['One', 'Two', 'Three'] },
    ],
  };

  /** The `others` section of the advanced perception report with the round `raters`. */
  const othersWith = (raters: RaterRound) => {
    const input = sampleResultInputV2('brand-perception', 'advanced');
    return JSON.stringify(section(buildReportV2(input.instrument, scoreTestV2(input, { raters })), 'others'));
  };

  it('says how many answered while the round is open, and asks to close it, never showing a view', () => {
    const others = othersWith({ status: 'open', answered: 4, pool: POOL });
    expect(others).toContain('4 answered so far');
    expect(others).toContain('once you close the round');
    expect(others).not.toContain('Sample clear');
  });

  it('says a round closed with fewer than three shows nothing, so no answer can be picked out', () => {
    const others = othersWith({ status: 'closed', answered: 2 });
    expect(others).toContain('The round closed with 2 answers');
    expect(others).toContain('no one answer can be picked out');
    expect(others).not.toContain('read together');
  });

  it('shows others’ view, pooled, once a closed round has enough answers', () => {
    const others = othersWith({ status: 'closed', answered: 3, pool: POOL });
    expect(others).toContain('From 3 people, read together');
    // Clear is in her words and picked by all three; kind by two of three, not in her words; bold by one only.
    expect(others).toContain('Seen as you see yourself: Sample clear.');
    expect(others).toContain('Seen by others, not in your own words: Sample kind.');
    expect(others).toContain('In your words, not seen yet: Sample steady.');
    expect(others).toContain('Already landing: Sample clear.');
    expect(others).not.toContain('Sample bold.');
    // Nothing of one rater: no written answer reaches the report.
    expect(others).not.toContain('Three');
  });
});

describe('what the real report data showed (#621, 2026-12-09)', () => {
  /** The take of `key` at `level` with its dimensions renamed by `rename`. */
  const renamed = (rename: (name: string) => string) => (i: ResultInputV2) => ({
    ...i,
    instrument: { ...i.instrument, dimensions: i.instrument.dimensions.map((d) => ({ ...d, name: rename(d.name) })) },
  });

  it('reads an archetype’s name naturally, whatever it starts with', () => {
    for (const level of ['basic', 'advanced'] as const) {
      const r = report(
        'archetype-shadow',
        level,
        renamed((name) => name.replace(/^Sample /, 'The ')),
      );
      const echoes = section(r, 'echoes')?.blocks[0];
      expect(echoes?.kind === 'echoes' && echoes.lead).toBe('Your primary archetype, The sage, echoes the spirit of:');
      const said = JSON.stringify(r.sections);
      expect(said).not.toMatch(/\b(Your|your|the|a) The\b/);
    }
    const reflection = JSON.stringify(
      section(
        report(
          'archetype-shadow',
          'advanced',
          renamed((name) => name.replace(/^Sample /, 'The ')),
        ),
        'reflection',
      ),
    );
    expect(reflection).toContain('Under pressure, The sage may take over in you.');
    expect(reflection).toContain('You admire The caregiver in others');
  });

  it('shows the lens code and how the person meets pressure apart, never as a fifth letter', () => {
    expect(lensCodeLabel('ENTJ', 'T')).toBe('ENTJ · alert');
    expect(lensCodeLabel('INxP', 'A')).toBe('INxP · steady');
    expect(lensCodeLabel('ENTJ', null)).toBe('ENTJ');
    expect(PRESSURE_WORDS).toEqual({ A: 'steady', T: 'alert' });
    for (const level of ['basic', 'advanced'] as const) {
      const r = report('personality', level);
      const said = JSON.stringify(r.sections);
      expect(said).not.toMatch(/\b[EIx][NSx][FTx][JPx][AT]\b/);
      const lens = section(r, 'lens')?.blocks[0];
      expect(lens?.kind === 'text' && lens.text).toMatch(/^Your lens code is [EIx][NSx][FTx][JPx] · (steady|alert)/);
      expect(said).not.toContain('(A)');
      expect(said).not.toContain('(T)');
    }
  });

  it('keeps a shadow side’s softening beside its line from the report key', () => {
    const pattern = [5, 5, 5, 1];
    const r = report('personality', 'advanced', (i) => ({
      ...i,
      answers: Object.fromEntries(Object.keys(i.answers).map((k, n) => [k, pattern[n % 4] ?? 3])),
      instrument: {
        ...i.instrument,
        report: {
          ...i.instrument.report,
          lines: [
            ...(i.instrument.report?.lines ?? []),
            { key: 'shadow:opposing', text: 'Sample line for the opposing voice.' },
            { key: 'shadow:transformer:Te', text: 'Sample line for the transformer.' },
          ],
        },
      },
    }));
    const sides = section(r, 'shadow')?.blocks[1];
    if (sides?.kind !== 'items') throw new Error('no shadow sides');
    const [opposing, , , transformer] = sides.items;
    expect(opposing?.text).toBe(`Sample line for the opposing voice. ${SOFTENED_NOTE}`);
    expect(transformer?.text).toMatch(/^Sample line for the transformer\./);
    // Every softened side says so, with a line or without one.
    const softened = sides.items.filter((item) => item.text.endsWith(SOFTENED_NOTE));
    expect(softened.length).toBeGreaterThan(0);
  });

  it('names a starred slider left in the middle by its two ends, open either way', () => {
    const r = report('values-why', 'advanced', (i) => ({
      ...i,
      answers: { ...i.answers, 'l-pace': { value: 0, importance: 3 } },
    }));
    const lifestyle = section(r, 'lifestyle')?.blocks[0];
    if (lifestyle?.kind !== 'items') throw new Error('no lifestyle');
    expect(lifestyle.items[0]).toEqual({
      title: 'Sample: steady pace or Sample: fast pace',
      text: 'Open either way, and one that matters a lot to you.',
      basedOn: ['Sample: steady pace or Sample: fast pace: your slider'],
    });
    expect(JSON.stringify(lifestyle)).not.toContain('l-pace');
  });
});
