// Where a person is on the way to their analyses (#542), read once for the interview's and the analyses' use cases:
// their profile, the latest finished take of each test, every interview and the ones they finished. Read from the
// store as the person, so it is only ever their own.
import { type LatestTakes, allFourTaken, latestTakes } from '../domain/ai-input';
import type { TestRecord } from '../domain/history';
import type { InstrumentKey } from '../domain/instrument';
import { type FinishedInterview, type Interview, splitInterviews } from '../domain/interview';
import { isBrandStage, stageRank } from '../domain/stages';
import type { BrandProfile } from '../domain/start';
import type { BrandStore } from './ports';

/** A person's journey so far, as the interview and the analyses need it. */
export interface Journey {
  readonly profile: BrandProfile | null;
  /** The latest finished take of each test. */
  readonly takes: LatestTakes;
  /** Every interview, oldest first. */
  readonly interviews: readonly Interview[];
  /** The interviews they finished. */
  readonly finished: readonly FinishedInterview[];
}

/** Reads the person's journey from the store, in parallel. */
export async function readJourney(store: BrandStore): Promise<Journey> {
  const [profile, records, turns, finished] = await Promise.all([
    store.profile(),
    store.tests(),
    store.interviewTurns(),
    store.finishedInterviews(),
  ]);
  return { profile, takes: latestTakes(records), interviews: splitInterviews(turns), finished };
}

/**
 * Whether the four tests are done, so the interview may begin: the person's stage is `tested` or later, and each of
 * the four tests has a finished take to build on.
 */
export function testsDone(
  profile: BrandProfile | null,
  takes: LatestTakes,
): takes is Record<InstrumentKey, TestRecord> {
  const reached = profile !== null && isBrandStage(profile.stage) && stageRank(profile.stage) >= stageRank('tested');
  return reached && allFourTaken(takes);
}

/** The person's latest interview, finished or not, or null before the first. */
export function latestInterview(journey: Journey): Interview | null {
  return journey.interviews[journey.interviews.length - 1] ?? null;
}
