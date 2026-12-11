// The five tests on the brand journey (#635): while `BRAND_TESTS_V2` is on, the roadmap, the interview and My
// Analyses move from the four first tests to the five (#617, #621). A test counts as taken once a level of it is
// finished (basic, or advanced), as its results page reads it (`brand_result_input_v2`): a take finished at its level,
// or going on at advanced, whose basic level is finished. The four first tests are kept for people who took them
// before the switch: their results stay theirs to see, and the four done still lead on to the interview. Pure.
import { type Level, TEST_KEYS, type TestKey, isTestKey } from './instrument-v2';
import { BRAND_ROUTES, testV2Path, testV2ResultsPath } from './routes';
import { type MyTestV2, type TakeV2, type TestV2Listing, takeProgress } from './session-v2';

/**
 * The five tests' switch as the brand pages read it (`server/tests-v2-flag.ts`'s `BRAND_TESTS_V2`): `on`, the journey
 * runs on the five; `sample`, it stays on the four, and only the five's synthetic sample shows; `off`, the four alone.
 */
export type TestsV2Switch = 'on' | 'sample' | 'off';

/** The five tests' names on the roadmap and My Analyses, by key: short, and the same whatever the tests' own titles. */
export const FIVE_TEST_NAMES: Readonly<Record<TestKey, string>> = {
  personality: 'Personality',
  'values-why': 'Values and why',
  'strengths-career': 'Strengths and career',
  'archetype-shadow': 'Archetype and shadow',
  'brand-perception': 'Brand perception',
};

/** Each level in the person's words. */
export const LEVEL_NAMES: Readonly<Record<Level, string>> = { basic: 'Basic', advanced: 'Advanced' };

/**
 * The level of a take that is finished, or null: the take's own once it is finished, basic while it goes on at
 * advanced (its basic level was finished first), none while a basic take is in progress or before a take.
 */
export function finishedLevel(take: TakeV2 | null | undefined): Level | null {
  if (!take) return null;
  if (take.status === 'completed') return take.level;
  return take.level === 'advanced' ? 'basic' : null;
}

/** Whether every one of the five tests is among `keys`: the tests with a finished level. */
export function allFiveFinished(keys: Iterable<string>): boolean {
  const finished = new Set([...keys].filter(isTestKey));
  return TEST_KEYS.every((key) => finished.has(key));
}

/** One of the five tests as the roadmap reads it: its listing, and the person's latest take of it (none yet: null). */
export interface FiveTestRead {
  readonly listing: TestV2Listing;
  readonly test: MyTestV2 | null;
}

/** Whether every one of the five tests has a finished level, from the roadmap's reads. */
export function fiveTestsDone(reads: readonly FiveTestRead[]): boolean {
  return allFiveFinished(
    reads.filter((read) => finishedLevel(read.test?.take) !== null).map((read) => read.listing.key),
  );
}

/** One of the five tests as a sub-step of the roadmap's step 2: its level, state and progress, and its two pages. */
export interface RoadmapTestV2 {
  readonly key: TestKey;
  readonly name: string;
  readonly state: 'not_started' | 'in_progress' | 'done';
  /** The level the take is at now (basic before a take): what *in progress* and the progress are of. */
  readonly level: Level;
  /** The highest level finished, whose results show; null before one is. */
  readonly finished: Level | null;
  /** How far the take is at its level, while it is in progress. */
  readonly progress: { readonly answered: number; readonly total: number } | null;
  /** When its latest level was finished (ISO 8601), once one is and the take isn't going on. */
  readonly doneAt: string | null;
  /** The test's own page (#617): its intro before a take, the take where it stopped, or the finished take. */
  readonly href: string;
  /** Its results page (#621), once a level is finished. */
  readonly results: string | null;
}

/**
 * Step 2's sub-steps while the five tests are on: one per active test of the five, in the order they are taken, with
 * the level each is at, how far it is, and its test and results pages.
 */
export function roadmapTestsV2(reads: readonly FiveTestRead[]): RoadmapTestV2[] {
  return reads.flatMap((read): RoadmapTestV2[] => {
    const key = read.listing.key;
    if (!isTestKey(key)) return [];
    const take = read.test?.take ?? null;
    const finished = finishedLevel(take);
    const open = take !== null && take.status === 'in_progress';
    const progress = read.test && take ? takeProgress(read.test)[take.level] : null;
    return [
      {
        key,
        name: FIVE_TEST_NAMES[key],
        state: open ? 'in_progress' : take ? 'done' : 'not_started',
        level: take?.level ?? 'basic',
        finished,
        progress: open && progress ? { answered: progress.done, total: progress.total } : null,
        doneAt: take?.status === 'completed' ? take.completedAt : null,
        href: testV2Path(key),
        results: finished ? testV2ResultsPath(key) : null,
      },
    ];
  });
}

/**
 * How long the five tests' basic levels take, in words: the minutes the tests give, added up, when every one of them
 * gives them; else said without a number.
 */
export function fiveTestsTime(listings: readonly TestV2Listing[] | null): string {
  const minutes = listings?.map((listing) => listing.minutes?.basic);
  if (!minutes || minutes.length === 0 || minutes.some((value) => value === undefined))
    return 'A few minutes each at the basic level';
  const total = minutes.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  return `About ${String(total)} minutes in all at the basic level`;
}

/** The sample's results page of one of the five tests at basic (#621), which reads and saves nothing. */
export function sampleResultsPath(key: TestKey): string {
  return `${BRAND_ROUTES.testsV2SampleResults}?test=${encodeURIComponent(key)}&level=basic`;
}

/** The five tests' sample, as the roadmap points to it while the switch is `sample`: a preview that saves nothing. */
export interface RoadmapSampleV2 {
  /** The sample of the tests' pages (#617). */
  readonly href: string;
  /** Each of the five, with its sample results page (#621). */
  readonly tests: readonly { readonly key: TestKey; readonly name: string; readonly results: string }[];
}

/** The five tests' sample, for the roadmap while the switch is `sample`. */
export function roadmapSampleV2(): RoadmapSampleV2 {
  return {
    href: BRAND_ROUTES.testsV2Sample,
    tests: TEST_KEYS.map((key) => ({ key, name: FIVE_TEST_NAMES[key], results: sampleResultsPath(key) })),
  };
}
