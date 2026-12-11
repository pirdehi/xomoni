import { describe, expect, it } from 'vitest';
import {
  AI_REQUESTS_PER_MINUTE,
  COACH_QUESTIONS_PER_MINUTE,
  INTERVIEW_WRITES_PER_MINUTE,
  RATER_LINK_WRITES_PER_MINUTE,
  aiLimiter,
  brandOnce,
  coachLimiter,
  interviewLimiter,
  raterLinkLimiter,
} from './limits';

describe('the interview’s and the analyses’ limits (#542)', () => {
  it('lets a person send 30 interview writes a minute, then asks them to wait', () => {
    expect(INTERVIEW_WRITES_PER_MINUTE).toBe(30);
    const person = 'limits-interview';
    for (let i = 0; i < INTERVIEW_WRITES_PER_MINUTE; i++) expect(interviewLimiter(person)).toEqual({ ok: true });
    expect(interviewLimiter(person)).toMatchObject({ ok: false });
    expect(interviewLimiter('someone-else')).toEqual({ ok: true });
  });

  it('lets a person ask the brand AI 12 times a minute, then asks them to wait', () => {
    expect(AI_REQUESTS_PER_MINUTE).toBe(12);
    const person = 'limits-ai';
    for (let i = 0; i < AI_REQUESTS_PER_MINUTE; i++) expect(aiLimiter(person)).toEqual({ ok: true });
    const refused = aiLimiter(person);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.retryAfterMs).toBeGreaterThan(0);
  });

  it('lets a person ask the coach 10 questions a minute, then asks them to wait (#546)', () => {
    expect(COACH_QUESTIONS_PER_MINUTE).toBe(10);
    const person = 'limits-coach';
    for (let i = 0; i < COACH_QUESTIONS_PER_MINUTE; i++) expect(coachLimiter(person)).toEqual({ ok: true });
    expect(coachLimiter(person)).toMatchObject({ ok: false });
    expect(coachLimiter('someone-else')).toEqual({ ok: true });
  });

  it('lets a person make or revoke rater links 20 times a minute, then asks them to wait (#619)', () => {
    expect(RATER_LINK_WRITES_PER_MINUTE).toBe(20);
    const person = 'limits-raters';
    for (let i = 0; i < RATER_LINK_WRITES_PER_MINUTE; i++) expect(raterLinkLimiter(person)).toEqual({ ok: true });
    expect(raterLinkLimiter(person)).toMatchObject({ ok: false });
    expect(raterLinkLimiter('someone-else')).toEqual({ ok: true });
  });

  it('runs one piece of work per key at a time', async () => {
    expect(await brandOnce('limits-once', () => Promise.resolve(1))).toEqual({ busy: false, value: 1 });
  });
});
