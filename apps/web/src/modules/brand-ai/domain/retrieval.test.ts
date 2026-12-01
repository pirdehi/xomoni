import { describe, expect, it } from 'vitest';
import { KNOWLEDGE_LIMITS, mergeNotes, rankedScores, retrievalOf, searchQueryOf } from './retrieval';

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
