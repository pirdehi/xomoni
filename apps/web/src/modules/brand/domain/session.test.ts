import { describe, expect, it } from 'vitest';
import { ShapeError, isLikertScores, parseActiveInstruments, parseScores, parseTestSession } from './session';

/** A session as `brand_test_session` returns it, for a Likert test in progress. */
const LIKERT_SESSION_JSON = {
  id: '00000000-0000-4000-a000-000000000001',
  status: 'in_progress',
  started_at: '2026-12-01T10:00:00Z',
  completed_at: null,
  instrument: {
    key: 'archetypes',
    version: 1,
    kind: 'likert',
    title: 'Archetypes',
    intro: 'Answer as you are.',
    scale: { min: 1, max: 5, labels: ['1', '2', '3', '4', '5'] },
    dimensions: [{ key: 'sage', name: 'The Sage', description: 'Seeks truth.' }],
    items: [{ key: 'a01', text: 'I like to understand.' }],
  },
  answers: { a01: 4 },
  scores: null,
};

describe('parseTestSession (#541)', () => {
  it('reads a Likert session in progress', () => {
    expect(parseTestSession(LIKERT_SESSION_JSON)).toEqual({
      id: LIKERT_SESSION_JSON.id,
      status: 'in_progress',
      startedAt: '2026-12-01T10:00:00Z',
      completedAt: null,
      instrument: LIKERT_SESSION_JSON.instrument,
      answers: { a01: 4 },
      scores: null,
    });
  });

  it('reads a finished questionnaire, filling in `required` where the database left it out', () => {
    const session = parseTestSession({
      ...LIKERT_SESSION_JSON,
      status: 'completed',
      completed_at: '2026-12-01T10:20:00Z',
      instrument: {
        key: 'professional',
        version: 2,
        kind: 'questionnaire',
        title: 'Work',
        intro: 'About work.',
        items: [
          { key: 'role', text: 'Role?', type: 'text', maxLength: 120 },
          { key: 'skills', text: 'Skills?', type: 'multichoice', options: ['A', 'B'], required: false },
        ],
      },
      answers: { role: 'Chef', skills: ['A'] },
      scores: {},
    });
    expect(session?.instrument.items[0]).toMatchObject({ key: 'role', required: true, maxLength: 120 });
    expect(session?.scores).toEqual({});
  });

  it('is null when the function found no session of the caller', () => {
    expect(parseTestSession(null)).toBeNull();
    expect(parseTestSession(undefined)).toBeNull();
  });

  it('throws on anything else, naming the function', () => {
    expect(() => parseTestSession({ ...LIKERT_SESSION_JSON, status: 'paused' })).toThrow(ShapeError);
    expect(() => parseTestSession({ id: 'x' })).toThrow(/brand_test_session/);
  });
});

describe('parseActiveInstruments', () => {
  it('reads the active tests in order, and none from nothing', () => {
    const list = [
      { key: 'archetypes', version: 1, kind: 'likert', title: 'A', intro: 'I', items: 48 },
      { key: 'professional', version: 1, kind: 'questionnaire', title: 'P', intro: 'I', items: 12 },
    ];
    expect(parseActiveInstruments(list)).toEqual(list);
    expect(parseActiveInstruments(null)).toEqual([]);
    expect(() => parseActiveInstruments([{ key: 'x' }])).toThrow(ShapeError);
  });
});

describe('parseScores and isLikertScores', () => {
  it('reads a Likert result and a questionnaire’s empty one', () => {
    const likert = parseScores({ dimensions: { sage: 87.5 }, primary: 'sage' });
    expect(isLikertScores(likert)).toBe(true);
    const none = parseScores({});
    expect(isLikertScores(none)).toBe(false);
    expect(isLikertScores(null)).toBe(false);
  });

  it('throws on a result in any other shape', () => {
    expect(() => parseScores({ dimensions: { sage: 'high' } })).toThrow(ShapeError);
    expect(() => parseScores({ total: 3 })).toThrow(/brand_test_results/);
  });
});
