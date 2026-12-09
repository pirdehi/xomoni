import { describe, expect, it } from 'vitest';
import {
  type ReportKeyV2,
  REPORT_KEY_PATTERN,
  echoesOf,
  lineOf,
  linksOf,
  reportKeyProblems,
  reportKeyV2,
} from './report-key-v2';

const scope = {
  dimensions: new Set(['warmth', 'order', 'care', 'drive', 'sage', 'hero', 'r', 'i', 'a', 's', 'e', 'c']),
  domains: new Set(['social', 'steady']),
};

/** A report key checked by its schema, then its problems against the scope. */
function problemsOf(report: unknown): string[] {
  const checked = reportKeyV2.safeParse(report);
  if (!checked.success) return checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
  return reportKeyProblems(checked.data, scope).map((p) => `${p.path.join('.')}: ${p.message}`);
}

const lens = {
  sources: {
    EI: { domain: 'social' },
    NS: { facets: [{ facet: 'warmth', weight: 2 }] },
    FT: { domain: 'social' },
    JP: { domain: 'steady' },
    AT: { domain: 'steady' },
  },
  anchors: {
    Se: [],
    Si: [],
    Ne: [{ facet: 'warmth' }],
    Ni: [],
    Te: [],
    Ti: [],
    Fe: [],
    Fi: [{ facet: 'order', reverse: true }],
  },
};

describe('a report key', () => {
  it('passes when everything it names is the test’s', () => {
    expect(
      problemsOf({
        stability: 'steady',
        lens,
        aspects: [{ key: 'warm', name: 'Warm', domain: 'social', facets: ['warmth'] }],
        axes: [{ key: 'axis', name: 'Axis', positive: 'social', negative: 'steady' }],
        tensions: [{ a: 'care', b: 'drive', strength: 'strong' }],
        meaning: { presence: 'care', search: 'drive' },
        interests: ['r', 'i', 'a', 's', 'e', 'c'].map((d) => ({ dimension: d, letter: d.toUpperCase() })),
        careers: [
          { key: 'maker', title: 'Maker', code: 'RIA', strengths: ['order'], values: [], stage: 'entry', cluster: 'x' },
        ],
        workStyles: [{ key: 'focus', bigFive: { steady: 1, social: -1 } }],
        drives: [
          { key: 'up', name: 'Up', archetypes: ['hero'], opposite: 'in' },
          { key: 'in', name: 'In', archetypes: ['sage'], opposite: 'up' },
        ],
        links: [{ from: 'life-work', to: ['drive'] }],
        lines: [{ key: 'code:INTJ', text: 'A line.' }],
        echoes: [{ match: 'code:INTJ', kind: 'figure', name: 'Someone', reason: 'a reason.' }],
      }),
    ).toEqual([]);
    expect(problemsOf({})).toEqual([]);
  });

  it('refuses a name that isn’t the test’s, and a key or letter twice', () => {
    expect(problemsOf({ stability: 'warmth' })).toEqual(['stability: No domain "warmth".']);
    expect(problemsOf({ aspects: [{ key: 'x', name: 'X', domain: 'social', facets: ['ghost'] }] })).toEqual([
      'aspects.0.facets.0: No dimension "ghost".',
    ]);
    expect(problemsOf({ axes: [{ key: 'x', name: 'X', positive: 'ghost', negative: 'steady' }] })).toEqual([
      'axes.0.positive: No domain "ghost".',
    ]);
    expect(problemsOf({ tensions: [{ a: 'care', b: 'care', strength: 'moderate' }] })).toEqual([
      'tensions.0.b: A value doesn’t pull against itself.',
    ]);
    expect(problemsOf({ meaning: { presence: 'ghost', search: 'care', callingSearch: 'gone' } })).toEqual([
      'meaning.presence: No dimension "ghost".',
      'meaning.callingSearch: No dimension "gone".',
    ]);
    const letters = ['r', 'i', 'a', 's', 'e', 'c'].map((d) => ({ dimension: d, letter: 'R' }));
    expect(problemsOf({ interests: letters })).toHaveLength(5);
    expect(problemsOf({ interests: letters.slice(0, 5) })[0]).toMatch(/six interest types/);
    expect(problemsOf({ drives: [{ key: 'up', name: 'Up', archetypes: ['ghost'], opposite: 'down' }] })).toEqual([
      'drives.0.archetypes.0: No dimension "ghost".',
      'drives.0.opposite: No drive "down".',
    ]);
    expect(
      problemsOf({
        careers: [{ key: 'm', title: 'M', code: 'RRA', strengths: [], values: [], stage: 'entry', cluster: 'x' }],
      }),
    ).toEqual(['careers.0.code: Three different letters.']);
    expect(
      problemsOf({
        lines: [
          { key: 'a', text: 'One.' },
          { key: 'a', text: 'Two.' },
        ],
      }),
    ).toEqual(['lines.1: "a" is there twice.']);
    expect(problemsOf({ lens: { ...lens, sources: { ...lens.sources, EI: { domain: 'ghost' } } } })).toEqual([
      'lens.sources.EI.domain: No domain "ghost".',
    ]);
  });

  it('refuses markup, unknown fields and a career code that isn’t Holland’s', () => {
    expect(problemsOf({ lines: [{ key: 'a', text: '<script>x</script>' }] })).toEqual([
      'lines.0.text: Plain text only, with no HTML tags.',
    ]);
    expect(problemsOf({ echoes: [{ match: 'a', kind: 'actor', name: 'X', reason: 'y' }] })[0]).toMatch(
      /^echoes\.0\.kind/,
    );
    expect(problemsOf({ images: [] })[0]).toMatch(/^: /);
    expect(
      problemsOf({
        careers: [{ key: 'm', title: 'M', code: 'XYZ', strengths: [], values: [], stage: 'e', cluster: 'x' }],
      })[0],
    ).toMatch(/^careers\.0\.code/);
  });

  it('names lines and echoes by words joined with colons', () => {
    expect(REPORT_KEY_PATTERN.test('domain:openness:higher')).toBe(true);
    expect(REPORT_KEY_PATTERN.test('code:INTJ')).toBe(true);
    expect(REPORT_KEY_PATTERN.test('a:b:c:d:e')).toBe(false);
    expect(REPORT_KEY_PATTERN.test(':a')).toBe(false);
    expect(REPORT_KEY_PATTERN.test('a b')).toBe(false);
  });
});

describe('reading a report key', () => {
  const report: ReportKeyV2 = {
    lines: [{ key: 'value:care', text: 'Care line.' }],
    echoes: [
      { match: 'value:care', kind: 'figure', name: 'One', reason: 'r.' },
      { match: 'value:drive', kind: 'figure', name: 'Two', reason: 'r.' },
      { match: 'value:care', kind: 'character', name: 'Three', from: 'A film', reason: 'r.' },
    ],
    links: [{ from: 'life-work', to: ['drive', 'care'] }],
  };

  it('finds a line, the echoes of a match in order, and the links', () => {
    expect(lineOf(report, 'value:care')).toBe('Care line.');
    expect(lineOf(report, 'value:drive')).toBeUndefined();
    expect(lineOf(undefined, 'value:care')).toBeUndefined();
    expect(echoesOf(report, 'value:care').map((e) => e.name)).toEqual(['One', 'Three']);
    expect(echoesOf(undefined, 'value:care')).toEqual([]);
    expect(linksOf(report)).toEqual({ 'life-work': ['drive', 'care'] });
    expect(linksOf(undefined)).toEqual({});
  });
});
