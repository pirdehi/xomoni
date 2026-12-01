import { describe, expect, it } from 'vitest';
import { MAX_ANSWERS_PER_WRITE, isSessionId, parseAnswerWrite } from './answer-write';

const SESSION = '00000000-0000-4000-a000-000000000001';

describe('parseAnswerWrite (#541)', () => {
  it('takes a session and its answers: points, text, options, numbers and clears', () => {
    const write = {
      sessionId: SESSION,
      answers: { a01: 4, role: 'Chef', skills: ['A', 'B'], years: 12.5, story: null },
    };
    expect(parseAnswerWrite(write)).toEqual(write);
  });

  it('refuses anything but a write', () => {
    for (const body of [undefined, null, 'text', [], {}, { sessionId: SESSION }, { answers: { a01: 1 } }])
      expect(parseAnswerWrite(body), JSON.stringify(body)).toBeNull();
  });

  it('refuses a field it doesn’t know, so a score can never ride along', () => {
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { a01: 3 }, scores: { sage: 100 } })).toBeNull();
  });

  it('refuses a session id that isn’t a uuid, and an item key the database wouldn’t take', () => {
    expect(parseAnswerWrite({ sessionId: 'not-a-uuid', answers: { a01: 3 } })).toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { 'A 01': 3 } })).toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { ['x'.repeat(41)]: 3 } })).toBeNull();
  });

  it('caps each answer and their number', () => {
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { story: 'é'.repeat(4000) } })).not.toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { story: 'x'.repeat(4001) } })).toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { skills: Array(31).fill('A') } })).toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { skills: ['x'.repeat(201)] } })).toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { years: 2e9 } })).toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { years: Number.NaN } })).toBeNull();
    const many = Object.fromEntries(Array.from({ length: MAX_ANSWERS_PER_WRITE + 1 }, (_, i) => [`i${String(i)}`, 1]));
    expect(parseAnswerWrite({ sessionId: SESSION, answers: many })).toBeNull();
  });

  it('refuses a value of any other type', () => {
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { a01: true } })).toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { a01: { v: 1 } } })).toBeNull();
    expect(parseAnswerWrite({ sessionId: SESSION, answers: { skills: [1, 2] } })).toBeNull();
  });
});

describe('isSessionId', () => {
  it('is true only for a uuid', () => {
    expect(isSessionId(SESSION)).toBe(true);
    expect(isSessionId(SESSION.toUpperCase())).toBe(true);
    expect(isSessionId('../admin')).toBe(false);
    expect(isSessionId(42)).toBe(false);
  });
});
