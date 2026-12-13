// Every test result a person has, as My Analyses lists them (#635, the founder's structure of #630: "every result and
// report, each test's and the brand book's analyses"): each of the five tests' latest finished level, with its results
// page (#621), then each of the four first tests the person finished before the five, with its latest result, so a
// result taken before the switch is never lost. Pure.
import type { LatestTakes } from './ai-input';
import { FIVE_TEST_NAMES, LEVEL_NAMES } from './five-tests';
import { INSTRUMENT_KEYS } from './instrument';
import { type Level, TEST_KEYS, type TestKey } from './instrument-v2';
import { ROADMAP_TEST_NAMES } from './roadmap';
import { resultsPath, testV2ResultsPath } from './routes';

/** One of the five tests' finished levels, as the results list reads it. */
export interface FinishedLevelV2 {
  readonly test: TestKey;
  /** The level finished: basic while the take goes on at advanced. */
  readonly level: Level;
  /** When it was finished; null while the take goes on at advanced (going on clears it). */
  readonly completedAt: string | null;
}

/** One result on My Analyses: its test, the level for one of the five, when it was finished, and its page. */
export interface TestResultLink {
  readonly key: string;
  readonly name: string;
  /** The five tests (#617) or the four first tests (#541). */
  readonly set: 'five' | 'four';
  /** The level finished, for one of the five; null for the four, which have no levels. */
  readonly level: Level | null;
  /** The level's name in the person's words, or null for the four. */
  readonly levelName: string | null;
  /** When it was finished (ISO 8601), when known. */
  readonly finishedAt: string | null;
  readonly href: string;
}

/**
 * Every result in order: the five tests finished, in the order they are taken, then the four first tests finished, in
 * theirs. A test with no finished level or take is left out: My Discovery holds the tests themselves.
 */
export function testResultLinks(five: readonly FinishedLevelV2[], takes: LatestTakes): TestResultLink[] {
  const fives = TEST_KEYS.flatMap((key): TestResultLink[] => {
    const found = five.find((finished) => finished.test === key);
    return found
      ? [
          {
            key,
            name: FIVE_TEST_NAMES[key],
            set: 'five',
            level: found.level,
            levelName: LEVEL_NAMES[found.level],
            finishedAt: found.completedAt,
            href: testV2ResultsPath(key),
          },
        ]
      : [];
  });
  const fours = INSTRUMENT_KEYS.flatMap((key): TestResultLink[] => {
    const take = takes[key];
    return take
      ? [
          {
            key,
            name: ROADMAP_TEST_NAMES[key],
            set: 'four',
            level: null,
            levelName: null,
            finishedAt: take.completedAt,
            href: resultsPath(take.id),
          },
        ]
      : [];
  });
  return [...fives, ...fours];
}
