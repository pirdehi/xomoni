import { describe, expect, it } from 'vitest';
import {
  BRAND_CONSENT_VERSION,
  type BrandProfile,
  CAREER_STAGES,
  GOAL_MAX,
  ROLE_MAX,
  START_PROBLEMS,
  hasCurrentConsent,
  readStart,
} from './start';

const filled = {
  goal: '  Be known for clear writing  ',
  role: 'Technical writer',
  careerStage: 'Mid-career',
  adult: 'on',
  consent: 'on',
};

describe('readStart (#541)', () => {
  it('takes a filled form, trimming the goal and the role', () => {
    expect(readStart(filled)).toEqual({
      ok: true,
      input: { goal: 'Be known for clear writing', role: 'Technical writer', careerStage: 'Mid-career' },
    });
    expect(readStart({ ...filled, adult: true, consent: 'true' }).ok).toBe(true);
  });

  it('names every missing field, with its message', () => {
    expect(readStart({})).toEqual({ ok: false, fields: START_PROBLEMS });
  });

  it('refuses a blank goal or role, and one over its limit counted in characters', () => {
    expect(readStart({ ...filled, goal: '   ' })).toEqual({ ok: false, fields: { goal: START_PROBLEMS.goal } });
    expect(readStart({ ...filled, goal: 'é'.repeat(GOAL_MAX) }).ok).toBe(true);
    expect(readStart({ ...filled, goal: '😀'.repeat(GOAL_MAX + 1) }).ok).toBe(false);
    expect(readStart({ ...filled, role: 'x'.repeat(ROLE_MAX + 1) })).toEqual({
      ok: false,
      fields: { role: START_PROBLEMS.role },
    });
  });

  it('takes only a career stage from the list', () => {
    for (const stage of CAREER_STAGES) expect(readStart({ ...filled, careerStage: stage }).ok).toBe(true);
    expect(readStart({ ...filled, careerStage: 'Astronaut' })).toEqual({
      ok: false,
      fields: { careerStage: START_PROBLEMS.careerStage },
    });
  });

  it('needs the age and the consent ticked, and nothing else counts as ticked', () => {
    expect(readStart({ ...filled, adult: undefined })).toEqual({ ok: false, fields: { adult: START_PROBLEMS.adult } });
    expect(readStart({ ...filled, consent: 'off' })).toEqual({
      ok: false,
      fields: { consent: START_PROBLEMS.consent },
    });
    expect(readStart({ ...filled, goal: 42 }).ok).toBe(false);
  });

  it('ignores fields it doesn’t know', () => {
    expect(readStart({ ...filled, stage: 'book_ready', consent_version: 'old' }).ok).toBe(true);
  });
});

describe('hasCurrentConsent', () => {
  const profile: BrandProfile = {
    goal: 'Goal',
    role: 'Role',
    careerStage: 'Mid-career',
    stage: 'started',
    consentAt: '2026-12-01T10:00:00Z',
    consentVersion: BRAND_CONSENT_VERSION,
  };

  it('is true only for a consent to the version the page shows', () => {
    expect(hasCurrentConsent(profile)).toBe(true);
    expect(hasCurrentConsent({ ...profile, consentVersion: 'brand-2020-01-01' })).toBe(false);
    expect(hasCurrentConsent({ ...profile, consentAt: null, consentVersion: null })).toBe(false);
    expect(hasCurrentConsent(null)).toBe(false);
  });

  it('names a version the database accepts', () => {
    expect(BRAND_CONSENT_VERSION).toMatch(/^[A-Za-z0-9._-]{1,40}$/);
  });
});
