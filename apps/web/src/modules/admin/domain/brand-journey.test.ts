import { describe, expect, it } from 'vitest';
import {
  ANSWERS_JSON,
  ARCHETYPES_SESSION,
  BRAND_EMPTY_JSON,
  BRAND_JSON,
  FUNNEL_JSON,
  GRACE_ID,
  RETAKE_SESSION,
} from '@test/fakes/admin-console';
import {
  answerText,
  hasBrandActivity,
  jobCounts,
  consentLabel,
  parseBrandJourney,
  parseFunnel,
  parseScores,
  parseTestAnswers,
  percentOf,
} from './brand-journey';

describe('parseBrandJourney (#545)', () => {
  const grace = parseBrandJourney(BRAND_JSON)!;

  it('reads the account, its stage and its profile', () => {
    expect(grace).toMatchObject({ id: GRACE_ID, email: 'grace@example.com', stage: 'book_edited' });
    expect(grace.profile).toEqual({
      goal: 'Be known for French pastry',
      role: 'Pastry chef',
      careerStage: 'Mid-career',
      consentAt: '2026-11-20T10:00:00+00:00',
      consentVersion: 'v1',
      updatedAt: '2026-11-20T10:00:00+00:00',
    });
  });

  it('reads the timeline as the database orders it, with each event’s detail', () => {
    expect(grace.events.map((e) => e.kind)).toEqual([
      'book_edited',
      'book_ready',
      'analysed',
      'analysis_saved',
      'interview_done',
      'tests_completed',
      'test_started',
      'test_completed',
      'started',
    ]);
    expect(grace.events[0]).toMatchObject({ id: '9', detail: { book_id: 'b1' } });
  });

  it('reads each test with its instrument and scores, highest first, but no answers', () => {
    expect(grace.tests.map((t) => [t.id, t.status, t.answers])).toEqual([
      [RETAKE_SESSION, 'in_progress', 12],
      [expect.any(String), 'completed', 5],
      [ARCHETYPES_SESSION, 'completed', 48],
    ]);
    expect(grace.tests[2]).toMatchObject({
      instrumentKey: 'archetypes',
      instrumentVersion: 1,
      kind: 'likert',
      title: 'Archetype inventory',
      scores: {
        dimensions: [
          { key: 'sage', score: 87.5 },
          { key: 'creator', score: 75 },
          { key: 'hero', score: 62.5 },
        ],
        primary: 'sage',
        secondary: 'creator',
      },
    });
    expect(grace.tests[0]?.scores).toBeNull();
    expect(grace.tests[1]?.scores).toEqual({ dimensions: [], primary: null, secondary: null });
    expect(JSON.stringify(grace)).not.toContain('I look things up.');
  });

  it('reads the interview, the analyses as stored, the coach with its guardrail, and the AI usage', () => {
    expect(grace.interview.map((m) => m.role)).toEqual(['assistant', 'user']);
    expect(grace.analyses[0]).toMatchObject({ kind: 'archetype', model: 'glm-4.7-flash', promptVersion: 2 });
    expect(grace.analyses[0]?.content).toEqual(BRAND_JSON.analyses[0]?.content);
    expect(grace.coach.map((m) => m.inDomain)).toEqual([true, null, false]);
    expect(grace.aiUsage).toEqual({
      calls: 30,
      failed: 2,
      today: 1,
      tokensIn: 42000,
      tokensOut: 21000,
      lastAt: '2026-11-30T15:00:05+00:00',
    });
  });

  it('reads a book: its current version whole, every version and its sections’ jobs', () => {
    const book = grace.books[0]!;
    expect(book).toMatchObject({ id: 'b1', title: 'Grace’s brand book' });
    expect(book.current).toMatchObject({ id: 'v3', source: 'edited' });
    expect(book.current?.sections).toHaveLength(20);
    expect(book.versions.map((v) => v.source)).toEqual(['edited', 'restored', 'generated']);
    expect(book.jobs).toEqual([
      { sectionKey: 'cover', status: 'done', attempts: 1, error: null },
      { sectionKey: 'at-a-glance', status: 'failed', attempts: 3, error: 'Timed out' },
    ]);
    expect(jobCounts(book.jobs)).toEqual({ done: 1, failed: 1, running: 0, queued: 0, total: 2 });
  });

  it('reads an account that never started: signed up, nothing else', () => {
    const dee = parseBrandJourney(BRAND_EMPTY_JSON)!;
    expect(dee).toMatchObject({ stage: 'signed_up', profile: null, events: [], tests: [], books: [] });
    expect(hasBrandActivity(dee)).toBe(false);
    expect(hasBrandActivity(grace)).toBe(true);
  });

  it('is null for no account', () => {
    expect(parseBrandJourney(null)).toBeNull();
    expect(parseBrandJourney({ email: 'x@example.com' })).toBeNull();
  });

  it('reads odd JSON as empty and never throws', () => {
    const odd = parseBrandJourney({
      id: GRACE_ID,
      stage: 7,
      profile: 'yes',
      events: [null, { kind: 3, detail: [] }],
      tests: [{ instrument: 'x', scores: 'high', answers: 'many' }],
      interview: 'hello',
      analyses: [{ kind: 'archetype' }],
      coach: [{ in_domain: 'yes' }],
      books: [{ current: 'v1', versions: null, jobs: [{}] }],
      ai_usage: null,
    })!;
    expect(odd.stage).toBe('signed_up');
    expect(odd.profile).toMatchObject({ goal: null, consentAt: null });
    expect(odd.events).toEqual([
      { id: 'event-0', kind: 'unknown', detail: {}, createdAt: '' },
      { id: 'event-1', kind: 'unknown', detail: {}, createdAt: '' },
    ]);
    expect(odd.tests[0]).toMatchObject({ instrumentKey: '', answers: 0, scores: { dimensions: [] } });
    expect(odd.interview).toEqual([]);
    expect(odd.analyses[0]).toMatchObject({ content: null, model: null, promptVersion: null });
    expect(odd.coach[0]?.inDomain).toBeNull();
    expect(odd.books[0]).toMatchObject({ title: 'Brand book', versions: [], current: { id: 'version-0' } });
    expect(odd.aiUsage).toEqual({ calls: 0, failed: 0, today: 0, tokensIn: 0, tokensOut: 0, lastAt: null });
  });
});

describe('parseScores', () => {
  it('reads the dimensions highest first, dropping what isn’t a number', () => {
    expect(parseScores({ dimensions: { b: 50, a: 50, c: '75.5', d: 'high' } })).toEqual({
      dimensions: [
        { key: 'c', score: 75.5 },
        { key: 'a', score: 50 },
        { key: 'b', score: 50 },
      ],
      primary: null,
      secondary: null,
    });
    expect(parseScores(null)).toBeNull();
    expect(parseScores('x')).toEqual({ dimensions: [], primary: null, secondary: null });
  });
});

describe('parseTestAnswers', () => {
  it('reads a test’s answers with their questions, in order', () => {
    const answers = parseTestAnswers(ANSWERS_JSON)!;
    expect(answers).toMatchObject({
      sessionId: ARCHETYPES_SESSION,
      userId: GRACE_ID,
      status: 'completed',
      instrumentKey: 'archetypes',
      title: 'Archetype inventory',
      kind: 'likert',
    });
    expect(answers.answers).toEqual([
      {
        itemKey: 'a01',
        text: 'I look things up.',
        dimension: 'sage',
        reverse: false,
        value: 5,
        withheld: null,
        answeredAt: '2026-11-21T10:01:00+00:00',
      },
      {
        itemKey: 'a02',
        text: 'I avoid reading.',
        dimension: 'sage',
        reverse: true,
        value: 2,
        withheld: null,
        answeredAt: '2026-11-21T10:02:00+00:00',
      },
    ]);
  });

  it('is null for no test, and reads odd answers as far as it can', () => {
    expect(parseTestAnswers(null)).toBeNull();
    expect(parseTestAnswers({ answers: [] })).toBeNull();
    const odd = parseTestAnswers({
      session: { id: 's' },
      answers: [{}, { item_key: 'q', reverse: 'no', value: [1] }],
    })!;
    expect(odd.answers).toEqual([
      { itemKey: '1', text: null, dimension: null, reverse: null, value: null, withheld: null, answeredAt: null },
      { itemKey: 'q', text: null, dimension: null, reverse: null, value: [1], withheld: null, answeredAt: null },
    ]);
  });

  it('reads a take of the five tests: its level, a block’s statements, and each withheld answer with why (#622)', () => {
    const v2 = parseTestAnswers({
      session: { id: 's', user_id: 'u', status: 'in_progress', level: 'advanced' },
      instrument: { key: 'archetype-shadow', kind: 'parts', title: 'Shadow' },
      answers: [
        { item_key: 'fc1', text: ['Most of me', 'Least of me'], value: { most: 'a', least: 'b' } },
        { item_key: 'mb', text: 'How are you?', withheld: 'mood' },
        { item_key: 'w1', text: 'Private.', withheld: 'private' },
        { item_key: 'gw1', text: 'Inside.', withheld: 'section' },
        { item_key: 'x', withheld: 'everything', value: 3 },
      ],
    })!;
    expect(v2.level).toBe('advanced');
    expect(v2.answers.map((a) => [a.itemKey, a.text, a.withheld, a.value])).toEqual([
      ['fc1', 'Most of me / Least of me', null, { most: 'a', least: 'b' }],
      ['mb', 'How are you?', 'mood', null],
      ['w1', 'Private.', 'private', null],
      ['gw1', 'Inside.', 'section', null],
      ['x', null, null, 3],
    ]);
    expect(parseTestAnswers(ANSWERS_JSON)?.level).toBeNull();
  });
});

describe('consents in a journey (#622)', () => {
  it('reads each consent and names its scope', () => {
    const journey = parseBrandJourney({
      id: 'u',
      email: 'a@b.c',
      consents: [
        {
          scope: 'section:values-why:unlived',
          version: 'v1',
          adult: true,
          given_at: '2026-12-08T10:00:00Z',
          ended_at: '2026-12-08T11:00:00Z',
          end_reason: 'withdrawn',
        },
        {
          scope: 'tests',
          version: 'v1',
          adult: true,
          given_at: '2026-12-08T09:00:00Z',
          ended_at: null,
          end_reason: null,
        },
      ],
      tests: [{ id: 't', instrument: { key: 'values-why', kind: 'parts' }, level: 'basic', status: 'in_progress' }],
    })!;
    expect(journey.consents).toEqual([
      {
        scope: 'section:values-why:unlived',
        version: 'v1',
        adult: true,
        givenAt: '2026-12-08T10:00:00Z',
        endedAt: '2026-12-08T11:00:00Z',
        endReason: 'withdrawn',
      },
      { scope: 'tests', version: 'v1', adult: true, givenAt: '2026-12-08T09:00:00Z', endedAt: null, endReason: null },
    ]);
    expect(journey.tests[0]?.level).toBe('basic');
    expect(parseBrandJourney({ id: 'u', email: 'a@b.c' })?.consents).toEqual([]);
    expect(consentLabel('tests')).toBe('The five tests');
    expect(consentLabel('mood')).toBe('The mood checks');
    expect(consentLabel('section:values-why:unlived')).toBe('Opt-in section: values-why / unlived');
    expect(consentLabel('odd')).toBe('odd');
  });
});

describe('answerText', () => {
  it('writes each kind of answer', () => {
    expect(answerText(4)).toBe('4');
    expect(answerText('Pastry chef in Lyon')).toBe('Pastry chef in Lyon');
    expect(answerText(['Writing', 'Teaching'])).toBe('Writing, Teaching');
    expect(answerText(true)).toBe('true');
    expect(answerText({ other: 'x' })).toBe('{"other":"x"}');
    expect(answerText(null)).toBe('—');
    expect(answerText('')).toBe('—');
    expect(answerText([])).toBe('—');
  });
});

describe('parseFunnel', () => {
  it('reads the eight stages in order with how many are at each and reached it', () => {
    const funnel = parseFunnel(FUNNEL_JSON);
    expect(funnel.total).toBe(120);
    expect(funnel.stages.map((s) => [s.stage, s.accounts, s.reached])).toEqual([
      ['signed_up', 40, 120],
      ['started', 20, 80],
      ['testing', 25, 60],
      ['tested', 10, 35],
      ['interviewed', 5, 25],
      ['analysed', 8, 20],
      ['book_ready', 7, 12],
      ['book_edited', 5, 5],
    ]);
  });

  it('always has the eight stages: a missing one at 0, an unknown or repeated one dropped, never throwing', () => {
    const funnel = parseFunnel({
      stages: [
        { stage: 'book_edited', accounts: 1, reached: 1 },
        { stage: 'secret', accounts: 9, reached: 9 },
        { stage: 'signed_up', accounts: '3', reached: 4 },
        { stage: 'signed_up', accounts: 99, reached: 99 },
      ],
    });
    expect(funnel.stages).toHaveLength(8);
    expect(funnel.stages[0]).toEqual({ stage: 'signed_up', accounts: 3, reached: 4 });
    expect(funnel.stages[1]).toEqual({ stage: 'started', accounts: 0, reached: 0 });
    expect(funnel.total).toBe(4);
    expect(parseFunnel(null)).toEqual({ total: 0, stages: expect.any(Array) });
    expect(parseFunnel('x').stages.every((s) => s.accounts === 0)).toBe(true);
  });

  it('writes a share as a whole percentage, 0% of nothing', () => {
    expect(percentOf(35, 120)).toBe('29%');
    expect(percentOf(120, 120)).toBe('100%');
    expect(percentOf(3, 0)).toBe('0%');
  });
});
