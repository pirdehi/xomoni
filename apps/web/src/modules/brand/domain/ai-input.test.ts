import { describe, expect, it } from 'vitest';
import {
  SECTIONS_KEPT_FROM_AI,
  allFourTaken,
  coachInput,
  latestTakes,
  promptInput,
  sessionsOf,
  takenAt,
} from './ai-input';
import type { TestRecord } from './history';
import { splitInterviews } from './interview';
import type { BrandProfile } from './start';

const take = (id: string, key: string, completedAt: string | null, scores: TestRecord['scores'] = {}): TestRecord => ({
  id,
  key,
  version: 1,
  status: completedAt ? 'completed' : 'in_progress',
  startedAt: '2026-12-01T09:00:00Z',
  completedAt,
  scores: completedAt ? scores : null,
  progress: null,
});

const RECORDS: TestRecord[] = [
  take('a1', 'archetypes', '2026-12-01T10:00:00Z', { dimensions: { sage: 81.3, hero: 50 }, primary: 'sage' }),
  take('a2', 'archetypes', '2026-12-02T10:00:00Z', { dimensions: { sage: 62.5, hero: 87.5 }, primary: 'hero' }),
  take('a3', 'archetypes', null),
  take('b1', 'big-five', '2026-12-01T10:05:00Z', { dimensions: { extraversion: 45.04, intellect: 99.6 } }),
  take('v1', 'values', '2026-12-01T10:10:00Z', { dimensions: { benevolence: 91.7 } }),
  take('p1', 'professional', '2026-12-01T10:20:00Z'),
  take('x1', 'mbti', '2026-12-03T10:00:00Z', { dimensions: { intj: 100 } }),
];

/** A profile with more in it than the AI may read: the stage and the consent stay on the server. */
const PROFILE: BrandProfile = {
  goal: 'Be known for clear writing',
  role: 'Technical writer',
  careerStage: 'Mid-career',
  stage: 'tested',
  consentAt: '2026-12-01T09:00:00Z',
  consentVersion: 'brand-2026-12-01',
};

describe('the latest takes (#542)', () => {
  it('picks the newest finished take of each of the four tests; one in progress or another test doesn’t count', () => {
    const takes = latestTakes(RECORDS);
    expect(Object.keys(takes).sort()).toEqual(['archetypes', 'big-five', 'professional', 'values']);
    expect(takes.archetypes?.id).toBe('a2');
    expect(allFourTaken(takes)).toBe(true);
    expect(takenAt(takes)).toEqual([
      '2026-12-02T10:00:00Z',
      '2026-12-01T10:05:00Z',
      '2026-12-01T10:10:00Z',
      '2026-12-01T10:20:00Z',
    ]);
    if (allFourTaken(takes))
      expect(sessionsOf(takes)).toEqual({ archetypes: 'a2', 'big-five': 'b1', values: 'v1', professional: 'p1' });
  });

  it('keeps the newer whichever order the takes come in', () => {
    expect(latestTakes([...RECORDS].reverse()).archetypes?.id).toBe('a2');
  });

  it('knows when a test was never finished', () => {
    const takes = latestTakes(RECORDS.filter((record) => record.key !== 'values'));
    expect(allFourTaken(takes)).toBe(false);
    expect(takenAt(takes)[2]).toBeNull();
    expect(allFourTaken(latestTakes([]))).toBe(false);
  });
});

describe('what the brand AI is told (#542)', () => {
  const takes = latestTakes(RECORDS);
  if (!allFourTaken(takes)) throw new Error('fixture');
  const professional = {
    role: 'Writer',
    achievements: 'Cut support tickets by 30%.',
    known_for: '   ',
    channels_now: [],
    skills: ['Docs', 'APIs'],
    years_experience: 9,
  };

  it('is the goal, role and stage, the latest scores as shown, and the questionnaire’s answers', () => {
    expect(promptInput({ profile: PROFILE, takes, professional })).toEqual({
      profile: { goal: 'Be known for clear writing', role: 'Technical writer', career_stage: 'Mid-career' },
      scores: {
        archetypes: { sage: 63, hero: 88 },
        'big-five': { extraversion: 45, intellect: 100 },
        values: { benevolence: 92 },
      },
      answers: {
        professional: {
          role: 'Writer',
          achievements: 'Cut support tickets by 30%.',
          skills: ['Docs', 'APIs'],
          years_experience: 9,
        },
      },
    });
  });

  it('never carries the stage, the consent, a name, an email or anything else of the account', () => {
    const profile = { ...PROFILE, name: 'Ada', email: 'ada@example.com', userId: 'u1' } as BrandProfile;
    const input = promptInput({ profile, takes, professional: {} });
    const text = JSON.stringify(input);
    for (const word of ['Ada', 'ada@example.com', 'u1', 'tested', 'brand-2026-12-01', 'consent', 'email', 'name'])
      expect(text, word).not.toContain(word);
    expect(Object.keys(input)).toEqual(['profile', 'scores', 'answers']);
  });

  it('leaves out a profile field that is empty', () => {
    const input = promptInput({ profile: { ...PROFILE, goal: ' ', role: null }, takes, professional: {} });
    expect(input.profile).toEqual({ career_stage: 'Mid-career' });
  });

  it('adds the interview’s questions and answers for an analysis', () => {
    const [interview] = splitInterviews([
      { id: 'q1', role: 'assistant', content: 'Who do you serve?', createdAt: '2026-12-01T11:00:00Z' },
      { id: 'q2', role: 'assistant', content: 'What changed?', createdAt: '2026-12-01T11:00:01Z' },
      { id: 'a1', role: 'user', content: 'Founders.', createdAt: '2026-12-01T11:01:00Z' },
      { id: 'a2', role: 'user', content: 'Tickets fell.', createdAt: '2026-12-01T11:02:00Z' },
    ]);
    const input = promptInput({ profile: PROFILE, takes, professional: {}, interview: interview! });
    expect(input.interview).toEqual([
      { question: 'Who do you serve?', answer: 'Founders.' },
      { question: 'What changed?', answer: 'Tickets fell.' },
    ]);
  });

  it('adds the five tests’ readings when a level of one is finished, and nothing when none is (#621)', () => {
    const testsV2 = { 'values-why': { level: 'basic' as const, top_values: ['Care'] } };
    expect(promptInput({ profile: PROFILE, takes, professional: {}, testsV2 }).tests_v2).toEqual(testsV2);
    expect(promptInput({ profile: PROFILE, takes, professional: {} })).not.toHaveProperty('tests_v2');
    expect(coachInput({ profile: PROFILE, takes: {}, professional: {}, testsV2 }).tests_v2).toEqual(testsV2);
    expect(coachInput({ profile: PROFILE, takes: {}, professional: {} })).not.toHaveProperty('tests_v2');
  });
});

describe('what the coach is told (#546)', () => {
  const analysis = (key: string, text = 'Your archetype leads with wisdom.') => ({
    key,
    title: `Your ${key} analysis`,
    blocks: [{ type: 'paragraph', text }],
  });
  const [interview] = splitInterviews([
    { id: 'q1', role: 'assistant', content: 'Who do you serve?', createdAt: '2026-12-01T11:00:00Z' },
    { id: 'a1', role: 'user', content: 'Founders.', createdAt: '2026-12-01T11:01:00Z' },
  ]);

  it('is what the person has so far: a test or two, and nothing yet of the interview, analyses or book', () => {
    const takes = latestTakes(RECORDS.filter((record) => record.key === 'archetypes'));
    expect(coachInput({ profile: PROFILE, takes, professional: {} })).toEqual({
      profile: { goal: 'Be known for clear writing', role: 'Technical writer', career_stage: 'Mid-career' },
      scores: { archetypes: { sage: 63, hero: 88 } },
      answers: { professional: {} },
    });
    expect(coachInput({ profile: PROFILE, takes: {}, professional: {}, interview: null, book: null }).scores).toEqual(
      {},
    );
  });

  it('adds the interview, the latest analysis of each kind and the book’s current sections', () => {
    const input = coachInput({
      profile: PROFILE,
      takes: latestTakes(RECORDS),
      professional: { role: 'Writer' },
      interview: interview!,
      analyses: { archetype: analysis('archetype'), professional: analysis('professional', 'You serve founders.') },
      book: [
        { key: 'cover', title: 'Ada’s brand', blocks: [{ type: 'heading', text: 'Clear writing' }] },
        { key: 'voice', blocks: [{ type: 'list', items: ['Plain', 'Warm'] }] },
      ],
    });
    expect(input.interview).toEqual([{ question: 'Who do you serve?', answer: 'Founders.' }]);
    expect(input.analyses).toEqual({
      archetype: analysis('archetype'),
      professional: analysis('professional', 'You serve founders.'),
    });
    expect(input.book).toEqual([
      { key: 'voice', title: 'Voice and tone', blocks: [{ type: 'list', items: ['Plain', 'Warm'] }] },
    ]);
    expect(input.answers.professional).toEqual({ role: 'Writer' });
  });

  it('never sends the book’s cover, where the person’s name and the book’s title may be (#543)', () => {
    expect(SECTIONS_KEPT_FROM_AI).toEqual(['cover']);
    const input = coachInput({
      profile: PROFILE,
      takes: {},
      professional: {},
      book: [{ key: 'cover', title: 'Ada Lovelace', blocks: [{ type: 'heading', text: 'Ada Lovelace, writer' }] }],
    });
    expect(input.book).toBeUndefined();
    expect(JSON.stringify(input)).not.toMatch(/Ada/);
  });

  it('reads stored content field by field: an analysis of another shape, or a field it doesn’t know, never goes', () => {
    const input = coachInput({
      profile: PROFILE,
      takes: {},
      professional: {},
      analyses: {
        archetype: { ...analysis('archetype'), secret: 'kept back' },
        personality: analysis('archetype'),
        professional: 'just text',
      },
      book: [
        { key: 'story', title: 'T', blocks: [{ type: 'paragraph', text: 'P', email: 'ada@example.com' }], owner: 'u1' },
        { title: 'No key', blocks: [{ type: 'paragraph', text: 'Left out' }] },
        { key: 'story', blocks: [] },
      ],
    });
    expect(input.analyses).toBeUndefined();
    expect(input.book).toEqual([{ key: 'story', title: 'T', blocks: [{ type: 'paragraph', text: 'P' }] }]);
    expect(JSON.stringify(input)).not.toMatch(/secret|kept back|ada@example|u1|Left out/);
    expect(coachInput({ profile: PROFILE, takes: {}, professional: {}, book: 'not a book' }).book).toBeUndefined();
  });

  it('never carries the stage, the consent, a name, an email or anything else of the account', () => {
    const profile = { ...PROFILE, name: 'Ada', email: 'ada@example.com', userId: 'u1' } as BrandProfile;
    const input = coachInput({ profile, takes: latestTakes(RECORDS), professional: {}, interview: interview! });
    const text = JSON.stringify(input);
    for (const word of ['Ada', 'ada@example.com', 'u1', 'tested', 'brand-2026-12-01', 'consent', 'email', 'name'])
      expect(text, word).not.toContain(word);
    expect(Object.keys(input)).toEqual(['profile', 'scores', 'answers', 'interview']);
  });
});
