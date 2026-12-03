import { describe, expect, it } from 'vitest';
import {
  EASE_ARRIVE,
  EASE_LEAVE,
  HERO_EYEBROW,
  HERO_QUESTIONS,
  HERO_QUESTIONS_TEXT,
  QUESTION_PERIOD,
  QUESTION_TIMING,
  heroLead,
  nextQuestion,
  turnMotion,
} from './hero';

describe('the hero’s four questions (#571)', () => {
  it('are the founder’s, in order, each split where it turns to italics', () => {
    expect(HERO_QUESTIONS.map((q) => q.text)).toEqual([
      'Who am I?',
      'What’s my purpose?',
      'What are my core values?',
      'What’s my legacy?',
    ]);
    expect(HERO_QUESTIONS.map((q) => [q.lead, q.accent])).toEqual([
      ['Who', 'am I?'],
      ['What’s my', 'purpose?'],
      ['What are my', 'core values?'],
      ['What’s my', 'legacy?'],
    ]);
    for (const q of HERO_QUESTIONS) expect(q.text).toBe(`${q.lead} ${q.accent}`);
    expect(new Set(HERO_QUESTIONS.map((q) => q.id)).size).toBe(4);
  });

  it('say what part of the brand book answers each', () => {
    expect(HERO_QUESTIONS.map((q) => q.caption)).toEqual([
      'Archetypes and personality',
      'Goals and direction',
      'What you stand for',
      'Your story and the mark you leave',
    ]);
  });

  it('read once, in order, as the heading’s text', () => {
    expect(HERO_QUESTIONS_TEXT).toBe('Who am I? What’s my purpose? What are my core values? What’s my legacy?');
  });

  it('come under a line that says what comes first, true whether or not the brand book is open', () => {
    expect(HERO_EYEBROW).toBe('Personal branding · Your brand book first');
    expect(HERO_EYEBROW).not.toMatch(/available|now|today|open/i);
  });
});

describe('heroLead', () => {
  it('says Xomoni helps you answer them while the brand book is on', () => {
    expect(heroLead(true, 20)).toBe(
      'Every personal brand begins with these four questions. Xomoni helps you answer them, step by step: short tests, a conversation with our brand AI, and a 20-section brand book that becomes your compass.',
    );
  });

  it('never presents the brand book as available while it is off: it will help', () => {
    const off = heroLead(false, 20);
    expect(off).toBe(
      'Every personal brand begins with these four questions. Xomoni’s brand book will help you answer them, step by step: short tests, a conversation with our brand AI, and a 20-section brand book that becomes your compass.',
    );
    expect(off).not.toMatch(/Xomoni helps|available|today|\bnow\b/i);
  });

  it('counts the brand book’s sections as the brand module does', () => {
    expect(heroLead(true, 21)).toContain('a 21-section brand book');
  });
});

describe('the questions’ rhythm', () => {
  it('times a turn as the approved prototype: in 2.2 s, held 3.2 s, out 2.3 s, the next one rising halfway out', () => {
    expect(QUESTION_TIMING).toEqual({ enter: 2200, hold: 3200, leave: 2300, overlap: 0.55 });
    expect(QUESTION_PERIOD).toBe(6665);
  });

  it('goes round the four, back to the first after the last', () => {
    expect([0, 1, 2, 3].map((i) => nextQuestion(i))).toEqual([1, 2, 3, 0]);
    expect(nextQuestion(1, 2)).toBe(0);
  });

  it('starts from the first for anything that isn’t a question’s index', () => {
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(nextQuestion(bad)).toBe(0);
    expect(nextQuestion(0, 0)).toBe(0);
  });
});

describe('turnMotion', () => {
  it('dissolves the question on show into a cloud and sharpens the next out of it', () => {
    const { leave, veil, enter } = turnMotion(false);
    expect(leave.keyframes).toEqual([
      { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0)', letterSpacing: '-0.02em' },
      { opacity: 0, filter: 'blur(20px)', transform: 'translateY(-10px)', letterSpacing: '0.06em' },
    ]);
    expect(leave).toMatchObject({ duration: 2300, delay: 0, easing: EASE_LEAVE });
    expect(enter.keyframes[0]).toMatchObject({ opacity: 0, filter: 'blur(18px)', letterSpacing: '0.05em' });
    expect(enter.keyframes[1]).toMatchObject({ opacity: 1, filter: 'blur(0px)', letterSpacing: '-0.02em' });
    expect(enter).toMatchObject({ duration: 2200, delay: 2300 * 0.55, easing: EASE_ARRIVE });
    // The veil crosses for the whole turn, thickest a little before halfway.
    expect(veil?.duration).toBe(4500);
    expect(veil?.keyframes.map((k) => k.opacity)).toEqual([0, 0.95, 0]);
    expect(veil?.keyframes[1]).toMatchObject({ offset: 0.45 });
  });

  it('only cross-fades under reduced motion: no blur, no movement, no letter-spacing and no veil', () => {
    const { leave, veil, enter } = turnMotion(true);
    expect(veil).toBeUndefined();
    for (const step of [leave, enter]) {
      for (const frame of step.keyframes) expect(Object.keys(frame)).toEqual(['opacity']);
      expect(step.easing).toBe('linear');
    }
    expect(leave.keyframes.map((k) => k.opacity)).toEqual([1, 0]);
    expect(enter.keyframes.map((k) => k.opacity)).toEqual([0, 1]);
  });
});
