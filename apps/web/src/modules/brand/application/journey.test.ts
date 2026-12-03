import { describe, expect, it } from 'vitest';
import { ALL_TAKEN, INTERVIEW_ID, PROFILE, TESTED_PROFILE, fakeBrandStore, testedStore } from '@test/fakes/brand';
import { latestTakes } from '../domain/ai-input';
import { latestInterview, readJourney, testsDone } from './journey';

describe('a person’s journey to their analyses (#542)', () => {
  it('reads the profile, the latest takes, the interviews and their finishes in one go', async () => {
    const store = testedStore({ answered: 6, finished: true });
    const journey = await readJourney(store);
    expect(journey.profile).toEqual(TESTED_PROFILE);
    expect(Object.keys(journey.takes).sort()).toEqual(['archetypes', 'big-five', 'professional', 'values']);
    expect(journey.interviews).toHaveLength(1);
    expect(journey.finished).toEqual([{ interviewId: INTERVIEW_ID, at: '2026-12-01T12:30:00Z' }]);
    expect(latestInterview(journey)?.id).toBe(INTERVIEW_ID);
  });

  it('has no latest interview before the first', async () => {
    expect(latestInterview(await readJourney(fakeBrandStore()))).toBeNull();
  });

  it('counts the tests done only at `tested` or later with all four taken', () => {
    const takes = latestTakes(ALL_TAKEN);
    expect(testsDone(TESTED_PROFILE, takes)).toBe(true);
    expect(testsDone({ ...TESTED_PROFILE, stage: 'book_edited' }, takes)).toBe(true);
    expect(testsDone(PROFILE, takes)).toBe(false);
    expect(testsDone({ ...TESTED_PROFILE, stage: 'unknown' }, takes)).toBe(false);
    expect(testsDone(null, takes)).toBe(false);
    expect(testsDone(TESTED_PROFILE, latestTakes(ALL_TAKEN.filter((take) => take.key !== 'values')))).toBe(false);
  });
});
