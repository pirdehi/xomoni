import { describe, expect, it } from 'vitest';
import {
  ANALYSIS_KINDS,
  type BrandTaskRequest,
  CALL_SETTINGS,
  REQUEST_LIMITS,
  callsNeeded,
  checkRequest,
  dataOf,
  formatOf,
  promptKeyOf,
  retrievalOf,
  searchQueryOf,
} from './tasks';

/** The PRD's 20 section keys, in order (§13). */
const SECTION_KEYS = [
  'cover',
  'at-a-glance',
  'story',
  'primary-archetype',
  'secondary-archetype',
  'personality',
  'values',
  'strengths',
  'identity-prism',
  'audience',
  'positioning',
  'promise-proof',
  'pillars',
  'voice',
  'messages',
  'bios',
  'visual',
  'channels',
  'plan-90',
  'guardrails',
];

describe('the task table (#540)', () => {
  it("runs the PRD's prompt keys", () => {
    expect(promptKeyOf({ kind: 'section', section: 'plan-90', data: {} })).toBe('book.plan-90');
    for (const analysis of ANALYSIS_KINDS)
      expect(promptKeyOf({ kind: 'analysis', analysis, data: {} })).toBe(`analysis.${analysis}`);
    expect(promptKeyOf({ kind: 'interview', data: {} })).toBe('interview');
    expect(promptKeyOf({ kind: 'coach', question: 'q', data: {} })).toBe('coach');
    expect(promptKeyOf({ kind: 'classify', text: 't' })).toBe('guardrail.classify');
  });

  it('retrieves knowledge by section tag, by analysis tag, for the interview, and by search for the coach', () => {
    expect(retrievalOf({ kind: 'section', section: 'voice', data: {} })).toEqual({
      by: 'tags',
      tags: ['section:voice'],
      limit: 8,
    });
    expect(retrievalOf({ kind: 'analysis', analysis: 'archetype', data: {} })).toEqual({
      by: 'tags',
      tags: ['analysis:archetype'],
      limit: 8,
    });
    expect(retrievalOf({ kind: 'interview', data: {} })).toEqual({ by: 'tags', tags: ['task:interview'], limit: 6 });
    expect(retrievalOf({ kind: 'coach', question: 'How do I sound warmer?', data: {} })).toEqual({
      by: 'search',
      query: 'how or sound or warmer',
      limit: 5,
    });
    expect(retrievalOf({ kind: 'coach', question: '?! a b', data: {} })).toBeNull();
    expect(retrievalOf({ kind: 'classify', text: 't' })).toBeNull();
  });

  it('describes the JSON each task answers', () => {
    expect(formatOf({ kind: 'section', section: 'voice', data: {} })).toContain('"key" is exactly "voice"');
    expect(formatOf({ kind: 'section', section: 'voice', data: {} })).toContain('"swatches"');
    expect(formatOf({ kind: 'analysis', analysis: 'personality', data: {} })).toContain('"title"');
    expect(formatOf({ kind: 'interview', data: {} })).toContain('five to eight');
    expect(formatOf({ kind: 'coach', question: 'q', data: {} })).toContain('"answer"');
    expect(formatOf({ kind: 'classify', text: 't' })).toContain('"in_domain"');
  });

  it("gives the model the coach's question and the text to classify inside the data", () => {
    expect(dataOf({ kind: 'coach', question: 'Q?', data: { a: 1 } })).toEqual({ question: 'Q?', person: { a: 1 } });
    expect(dataOf({ kind: 'classify', text: 'T' })).toEqual({ text: 'T' });
    expect(dataOf({ kind: 'section', section: 'voice', data: { a: 1 } })).toEqual({ a: 1 });
  });

  it('needs three calls for the coach (the question classified, the answer, the answer classified), else one', () => {
    expect(callsNeeded('coach')).toBe(3);
    for (const kind of ['section', 'analysis', 'interview', 'classify'] as const) expect(callsNeeded(kind)).toBe(1);
  });

  it('classifies deterministically and quickly, with thinking off for every task', () => {
    expect(CALL_SETTINGS.classify.temperature).toBeNull();
    for (const settings of Object.values(CALL_SETTINGS)) {
      expect(settings.thinking).toBe(false);
      expect(settings.timeoutMs).toBeLessThanOrEqual(settings.deadlineMs);
    }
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

describe('checkRequest (#540)', () => {
  it("takes every one of the contract's section keys and each analysis", () => {
    for (const section of SECTION_KEYS)
      expect(checkRequest({ kind: 'section', section, data: {} }), section).toBeNull();
    for (const analysis of ANALYSIS_KINDS) expect(checkRequest({ kind: 'analysis', analysis, data: {} })).toBeNull();
    expect(checkRequest({ kind: 'interview', data: { a: [1, 'b', null, true] } })).toBeNull();
  });

  it('refuses a section key of the wrong form, which could reach another prompt', () => {
    for (const section of ['', 'Voice', 'voice/../coach', 'voice.x', '-voice', 'a'.repeat(41), 'guardrail refusal'])
      expect(checkRequest({ kind: 'section', section, data: {} }), section).toEqual({
        kind: 'bad_request',
        problem: 'not a section key',
      });
  });

  it('refuses an analysis that does not exist', () => {
    const request = { kind: 'analysis', analysis: 'astrology', data: {} } as unknown as BrandTaskRequest;
    expect(checkRequest(request)).toEqual({ kind: 'bad_request', problem: 'not an analysis' });
  });

  it('refuses an empty question or text', () => {
    expect(checkRequest({ kind: 'coach', question: '  ', data: {} })).toEqual({
      kind: 'bad_request',
      problem: 'no question',
    });
    expect(checkRequest({ kind: 'classify', text: '' })).toEqual({ kind: 'bad_request', problem: 'no text' });
  });

  it('refuses data that is not a JSON object', () => {
    for (const data of [null, [], 'text', 3])
      expect(checkRequest({ kind: 'interview', data } as unknown as BrandTaskRequest)).toEqual({
        kind: 'bad_request',
        problem: 'data is not an object',
      });
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(checkRequest({ kind: 'interview', data: cycle } as unknown as BrandTaskRequest)).toEqual({
      kind: 'bad_request',
      problem: 'data is not JSON',
    });
  });

  it('caps the size of the data, the question and the text, counting characters', () => {
    const big = { text: 'x'.repeat(REQUEST_LIMITS.dataChars) };
    expect(checkRequest({ kind: 'interview', data: big })).toMatchObject({ kind: 'too_large', limit: 32_000 });
    expect(checkRequest({ kind: 'coach', question: 'q'.repeat(2_001), data: {} })).toEqual({
      kind: 'too_large',
      size: 2_001,
      limit: 2_000,
    });
    expect(checkRequest({ kind: 'coach', question: '🙂'.repeat(2_000), data: {} })).toBeNull();
    expect(checkRequest({ kind: 'classify', text: 't'.repeat(4_001) })).toEqual({
      kind: 'too_large',
      size: 4_001,
      limit: 4_000,
    });
    expect(checkRequest({ kind: 'coach', question: 'q', data: big })).toMatchObject({ kind: 'too_large' });
  });
});
