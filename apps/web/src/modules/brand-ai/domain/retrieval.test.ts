import { describe, expect, it } from 'vitest';
import { KNOWLEDGE_LIMITS, fiveTestsNames, mergeNotes, rankedScores, retrievalOf, searchQueryOf } from './retrieval';

const NON_CLINICAL = { tags: ['topic:ethics'], query: 'diagnosis', limit: 1 };

const data = {
  scores: {
    archetypes: { sage: 81, creator: 75, hero: 75, jester: 20 },
    'big-five': { extraversion: 45, 'emotional-stability': 60 },
    values: { security: 40, benevolence: 92, 'self-direction': 88, power: 10 },
  },
};

describe('retrievalOf (#540)', () => {
  it("reads a section's writing note, its section notes and the non-clinical standard, by the KB's own tags", () => {
    expect(retrievalOf({ kind: 'section', section: 'voice', data })).toEqual([
      { tags: ['section:voice'], query: 'write voice', limit: 1 },
      { tags: ['section:voice'], query: 'voice', limit: 6 },
      NON_CLINICAL,
    ]);
    expect(retrievalOf({ kind: 'section', section: 'plan-90', data: {} })[0]).toEqual({
      tags: ['section:plan-90'],
      query: 'write plan 90',
      limit: 1,
    });
    expect(retrievalOf({ kind: 'section', section: 'at-a-glance', data: {} })[1]).toEqual({
      tags: ['section:at-a-glance'],
      query: 'glance',
      limit: 6,
    });
  });

  it('adds the notes of the archetypes, Big Five domains or values the scores point to', () => {
    expect(retrievalOf({ kind: 'section', section: 'primary-archetype', data })[1]).toEqual({
      tags: ['topic:archetypes'],
      query: 'sage or creator or hero',
      limit: 3,
    });
    expect(retrievalOf({ kind: 'section', section: 'personality', data })[1]).toEqual({
      tags: ['topic:personality'],
      query: 'emotional or stability or extraversion',
      limit: 5,
    });
    expect(retrievalOf({ kind: 'section', section: 'values', data })[1]).toEqual({
      tags: ['topic:values'],
      query: 'benevolence or self or direction or security',
      limit: 3,
    });
    expect(retrievalOf({ kind: 'section', section: 'values', data: {} })).toHaveLength(3);
  });

  it("reads each analysis's method note (layer:foundation, topic:method) and its topic", () => {
    const method = (kind: string) => ({
      tags: ['layer:foundation', 'topic:method'],
      query: `${kind} analysis`,
      limit: 1,
    });
    expect(retrievalOf({ kind: 'analysis', analysis: 'archetype', data })).toEqual([
      method('archetype'),
      { tags: ['topic:archetypes'], query: 'reading or blend', limit: 2 },
      { tags: ['topic:archetypes'], query: 'sage or creator or hero', limit: 3 },
      NON_CLINICAL,
    ]);
    expect(retrievalOf({ kind: 'analysis', analysis: 'personality', data: {} })).toEqual([
      method('personality'),
      { tags: ['topic:personality'], query: 'reading or combinations', limit: 2 },
      NON_CLINICAL,
    ]);
    expect(retrievalOf({ kind: 'analysis', analysis: 'professional', data })).toEqual([
      method('professional'),
      { tags: ['topic:strengths', 'topic:expertise', 'topic:audience'], query: null, limit: 6 },
      NON_CLINICAL,
    ]);
  });

  it("reads the interview's design and sensitive-topics notes, the coach's search and scope, the classifier nothing", () => {
    expect(retrievalOf({ kind: 'interview', data })).toEqual([
      { tags: ['topic:interview'], query: null, limit: 2 },
      { tags: ['topic:ethics'], query: 'sensitive', limit: 1 },
    ]);
    expect(retrievalOf({ kind: 'coach', question: 'How long should my bio be?', data })).toEqual([
      { tags: [], query: 'how or long or should or bio', limit: 6 },
      { tags: ['topic:coaching'], query: null, limit: 1 },
    ]);
    expect(retrievalOf({ kind: 'coach', question: '?!', data })).toEqual([
      { tags: ['topic:coaching'], query: null, limit: 1 },
    ]);
    expect(retrievalOf({ kind: 'classify', text: 'x' })).toEqual([]);
  });
});

describe('retrievalOf a report’s narrative (#636)', () => {
  it('reads its test’s reading notes, the Barnum and echoes notes, and the non-clinical standard', () => {
    expect(retrievalOf({ kind: 'report', test: 'values-why', level: 'basic', data: {} })).toEqual([
      { tags: ['topic:values'], query: 'reading or score', limit: 2 },
      { tags: ['topic:ethics'], query: 'barnum', limit: 1 },
      { tags: ['topic:story'], query: 'echoes', limit: 1 },
      { tags: ['topic:ethics'], query: 'diagnosis', limit: 1 },
    ]);
    expect(retrievalOf({ kind: 'report', test: 'personality', level: 'advanced', data: {} })[0]?.tags).toEqual([
      'topic:personality',
    ]);
  });

  it('reads no topic for a test without one in the knowledge base', () => {
    expect(retrievalOf({ kind: 'report', test: 'brand-perception', level: 'basic', data: {} })).toHaveLength(3);
  });
});

/** The five tests' readings as the brand module sends them (`tests_v2`, #621): names as the person reads them. */
const tests_v2 = {
  'archetype-shadow': { level: 'basic', primary: 'Explorer', secondary: 'Sage', top_drive: 'Freedom' },
  personality: {
    level: 'advanced',
    domains: { Openness: { score: 4.1, band: 'high' }, 'Emotional stability': { score: 3, band: 'mid' } },
  },
  'values-why': { level: 'basic', top_values: ['Self-direction', 'Care', 'Achievement', 'Security'] },
};

describe('retrievalOf on the five tests (#680)', () => {
  const archetypes = (d: object) =>
    retrievalOf({ kind: 'section', section: 'primary-archetype', data: d }).find((lookup) =>
      lookup.tags.includes('topic:archetypes'),
    );
  const personality = (d: object) =>
    retrievalOf({ kind: 'section', section: 'personality', data: d }).find((lookup) =>
      lookup.tags.includes('topic:personality'),
    );
  const values = (d: object) =>
    retrievalOf({ kind: 'section', section: 'values', data: d }).find((lookup) => lookup.tags.includes('topic:values'));

  it('reads the five tests’ names for a person who took only the five', () => {
    expect(archetypes({ tests_v2 })).toEqual({ tags: ['topic:archetypes'], query: 'explorer or sage', limit: 3 });
    expect(personality({ tests_v2 })).toEqual({
      tags: ['topic:personality'],
      query: 'openness or emotional or stability',
      limit: 5,
    });
    expect(values({ tests_v2 })).toEqual({
      tags: ['topic:values'],
      query: 'self or direction or care or achievement',
      limit: 3,
    });
    expect(retrievalOf({ kind: 'analysis', analysis: 'archetype', data: { tests_v2 } })).toContainEqual({
      tags: ['topic:archetypes'],
      query: 'explorer or sage',
      limit: 3,
    });
  });

  it('keeps the four first tests’ scores for a person who took only the four', () => {
    expect(archetypes(data)?.query).toBe('sage or creator or hero');
    expect(personality(data)?.query).toBe('emotional or stability or extraversion');
    expect(values(data)?.query).toBe('benevolence or self or direction or security');
  });

  it('reads the five’s for a person with both, topic by topic, and the four’s where the five have no reading', () => {
    const both = { ...data, tests_v2: { 'archetype-shadow': tests_v2['archetype-shadow'] } };
    expect(archetypes(both)?.query).toBe('explorer or sage');
    expect(personality(both)?.query).toBe('emotional or stability or extraversion');
    expect(values(both)?.query).toBe('benevolence or self or direction or security');
  });

  it('falls back to the four’s when a five’s reading has no names: unscored, or not in the expected shape', () => {
    const unscored = { ...data, tests_v2: { 'archetype-shadow': { level: 'basic' }, personality: { level: 'basic' } } };
    expect(archetypes(unscored)?.query).toBe('sage or creator or hero');
    expect(personality(unscored)?.query).toBe('emotional or stability or extraversion');
    const odd = { ...data, tests_v2: { 'archetype-shadow': ['Explorer'], personality: { domains: ['Openness'] } } };
    expect(archetypes(odd)?.query).toBe('sage or creator or hero');
    expect(personality(odd)?.query).toBe('emotional or stability or extraversion');
    expect(values({ tests_v2: { 'values-why': { top_values: [1, null] } } })).toBeUndefined();
  });

  it('never lets a name add a search operator', () => {
    const tricky = { tests_v2: { 'archetype-shadow': { primary: '"The Sage" -or (x)', secondary: 'A' } } };
    expect(archetypes(tricky)?.query).toBe('the or sage');
  });
});

describe('fiveTestsNames (#680)', () => {
  it('lists the archetypes, the domains and the three highest values, as named', () => {
    expect(fiveTestsNames({ tests_v2 }, 'archetypes')).toEqual(['Explorer', 'Sage']);
    expect(fiveTestsNames({ tests_v2 }, 'personality')).toEqual(['Openness', 'Emotional stability']);
    expect(fiveTestsNames({ tests_v2 }, 'values')).toEqual(['Self-direction', 'Care', 'Achievement']);
    expect(fiveTestsNames({}, 'archetypes')).toEqual([]);
    expect(fiveTestsNames({ tests_v2: { personality: { domains: null } } }, 'personality')).toEqual([]);
  });
});

describe('searchQueryOf (#540)', () => {
  it("joins the question's distinct words with or, dropping short words and every operator", () => {
    expect(searchQueryOf('How long should my bio be? My BIO!')).toBe('how or long or should or bio');
    expect(searchQueryOf('"exact phrase" -excluded or (grouped)')).toBe('exact or phrase or excluded or grouped');
    expect(searchQueryOf('Café führung 2026')).toBe('café or führung or 2026');
    expect(searchQueryOf('?! a b')).toBeNull();
  });

  it('takes at most 12 words and 500 characters, as the database allows', () => {
    const many = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');
    expect(searchQueryOf(many)?.split(' or ')).toHaveLength(12);
    const long = Array.from({ length: 12 }, (_, i) => `${String.fromCharCode(97 + i)}${'x'.repeat(60)}`).join(' ');
    const query = searchQueryOf(long) ?? '';
    expect(query.length).toBeLessThanOrEqual(500);
    expect(query.split(' or ').length).toBeLessThan(12);
  });
});

describe('rankedScores (#540)', () => {
  it("lists an instrument's dimensions highest first, numbers only", () => {
    expect(rankedScores(data, 'archetypes')).toEqual(['sage', 'creator', 'hero', 'jester']);
    expect(rankedScores({ scores: { values: { a: 1, b: 'x', c: Number.NaN } } } as never, 'values')).toEqual(['a']);
    expect(rankedScores({ scores: { values: [1] } } as never, 'values')).toEqual([]);
    expect(rankedScores({}, 'values')).toEqual([]);
  });
});

describe('mergeNotes (#540)', () => {
  const note = (slug: string, body = 'b') => ({ slug, title: slug, body });

  it('keeps the order of the lookups and each note once', () => {
    expect(mergeNotes([[note('a'), note('b')], [note('b'), note('c')], []]).map((n) => n.slug)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('cuts a long note and stops at 12 notes or 28,000 characters', () => {
    const [cut] = mergeNotes([[note('long', 'x'.repeat(KNOWLEDGE_LIMITS.perNote + 100))]]);
    expect(cut?.body).toHaveLength(KNOWLEDGE_LIMITS.perNote + 1);
    expect(mergeNotes([Array.from({ length: 20 }, (_, i) => note(`n${i}`))])).toHaveLength(12);
    const big = Array.from({ length: 10 }, (_, i) => note(`big${i}`, 'y'.repeat(KNOWLEDGE_LIMITS.perNote)));
    expect(mergeNotes([big])).toHaveLength(6);
  });
});
