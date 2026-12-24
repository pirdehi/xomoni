// Where a person is on the way to their analyses (#542), read once for the interview's, the analyses', the book's and
// the coach's use cases: their profile, the latest finished take of each of the four tests, every interview and the
// ones they finished, and, while the five tests are on (#635), each of the five they finished a level of, scored. Read
// from the stores as the person, so it is only ever their own.
import { type LatestTakes, allFourTaken, latestTakes, takenAt } from '../domain/ai-input';
import type { Answers } from '../domain/answers';
import { allFiveFinished } from '../domain/five-tests';
import type { TestRecord } from '../domain/history';
import type { InstrumentKey } from '../domain/instrument';
import { type FinishedInterview, type Interview, splitInterviews } from '../domain/interview';
import { FOUR_TESTS, type JourneyTests, testsStepDone } from '../domain/journey';
import { isBrandStage, stageRank } from '../domain/stages';
import type { BrandProfile } from '../domain/start';
import type { BrandStore } from './ports';
import { type FinishedTestV2, finishedTestsV2 } from './results-v2';
import type { TestsV2Store } from './tests-v2';

/** A person's journey so far, as the interview and the analyses need it. */
export interface Journey {
  readonly profile: BrandProfile | null;
  /** The latest finished take of each of the four tests. */
  readonly takes: LatestTakes;
  /** Every interview, oldest first. */
  readonly interviews: readonly Interview[];
  /** The interviews they finished. */
  readonly finished: readonly FinishedInterview[];
  /**
   * Each of the five tests the person finished a level of, scored (#621), while the five tests are on (#635); empty
   * while they are off.
   */
  readonly testsV2: readonly FinishedTestV2[];
}

/**
 * Reads the person's journey from the store, in parallel; with `results` (the five tests' store, given only while
 * `BRAND_TESTS_V2` is on), the five tests they finished a level of too.
 */
export async function readJourney(store: BrandStore, results?: Pick<TestsV2Store, 'resultInput'>): Promise<Journey> {
  const [profile, records, turns, finished, testsV2] = await Promise.all([
    store.profile(),
    store.tests(),
    store.interviewTurns(),
    store.finishedInterviews(),
    results ? finishedTestsV2(results) : Promise.resolve([]),
  ]);
  return { profile, takes: latestTakes(records), interviews: splitInterviews(turns), finished, testsV2 };
}

/**
 * Whether the four first tests are done: the person's stage is `tested` or later, and each of the four has a finished
 * take to build on. People who took them before the five tests (#635) go on to the interview with them.
 */
export function fourTestsDone(
  profile: BrandProfile | null,
  takes: LatestTakes,
): takes is Record<InstrumentKey, TestRecord> {
  const reached = profile !== null && isBrandStage(profile.stage) && stageRank(profile.stage) >= stageRank('tested');
  return reached && allFourTaken(takes);
}

/**
 * Which tests the journey's step 2 is (#680), from a journey read with or without the five tests' store: the five,
 * with whether each has a finished level, while they are on (`on`, as `readJourney` was given their store), else the
 * four first tests.
 */
export function journeyTestsOf(journey: Pick<Journey, 'testsV2'>, on: boolean): JourneyTests {
  return on ? { five: true, fiveDone: fiveTestsFinished(journey) } : FOUR_TESTS;
}

/**
 * Which tests step 2 is for a page that reads only the profile (#680: the coach, the book): the four first tests
 * without `results`; with them (the five tests' store, given only while `BRAND_TESTS_V2` is on), the five. Whether each
 * of the five has a finished level is read only while it matters, before the stage says the tests are done (the four's
 * `tested`, or later); after, it is left false, as `testsStepDone` no longer reads it.
 */
export async function journeyTests(
  profile: BrandProfile | null,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<JourneyTests> {
  return (await journeyTestsProgress(profile, results)).tests;
}

/** Which tests step 2 is, and how many of the five have a finished level: null where it isn't read. */
export interface JourneyTestsProgress {
  readonly tests: JourneyTests;
  /**
   * How many of the five tests have a finished level, read only while it matters, as {@link journeyTests} reads it:
   * null on the four tests, and once the stage says the tests are done.
   */
  readonly finished: number | null;
}

/**
 * {@link journeyTests} with how many of the five are finished (#760): your brand book's outline says how far the tests
 * step is. It reads no more than {@link journeyTests} does.
 */
export async function journeyTestsProgress(
  profile: BrandProfile | null,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<JourneyTestsProgress> {
  if (!results) return { tests: FOUR_TESTS, finished: null };
  if (testsStepDone(profile?.stage ?? '', FOUR_TESTS))
    return { tests: { five: true, fiveDone: false }, finished: null };
  const testsV2 = await finishedTestsV2(results);
  return { tests: journeyTestsOf({ testsV2 }, true), finished: testsV2.length };
}

/** Whether each of the five tests has a finished level (#635), from the journey's scored five. */
export function fiveTestsFinished(journey: Pick<Journey, 'testsV2'>): boolean {
  return allFiveFinished(journey.testsV2.map((finished) => finished.result.test));
}

/**
 * Whether the tests are done, so the interview may begin: the five tests each finished at a level, while they are on
 * (#635), or the four first tests, for everyone who took them.
 */
export function testsDone(journey: Pick<Journey, 'profile' | 'takes' | 'testsV2'>): boolean {
  return fiveTestsFinished(journey) || fourTestsDone(journey.profile, journey.takes);
}

/**
 * When each test the journey builds on was last finished, the four's and the five's (#635): a test finished after the
 * latest interview began allows a retake of it, and says the analyses could use a new interview.
 */
export function testsTakenAt(journey: Pick<Journey, 'takes' | 'testsV2'>): (string | null)[] {
  return [...takenAt(journey.takes), ...journey.testsV2.map((finished) => finished.input.completedAt)];
}

/** The professional questionnaire's answers in its latest finished take, or none before one (#635: the five's people). */
export async function professionalAnswers(store: BrandStore, takes: LatestTakes): Promise<Answers> {
  const take = takes.professional;
  return take ? ((await store.session(take.id))?.answers ?? {}) : {};
}

/** The person's latest interview, finished or not, or null before the first. */
export function latestInterview(journey: Journey): Interview | null {
  return journey.interviews[journey.interviews.length - 1] ?? null;
}
