// The tests' overview in Sky material (#690): which painted picture each test's card carries, and which card is the
// next one to take, the one the sun marks and the only one whose action is primary. Pure.
import type { TestState } from './history';

/** The pictures the founder chose for the four tests' cards (2026-12-13), one per test. */
export const TEST_ART_NAMES = ['dial', 'rays', 'path', 'map'] as const;

/** One of the cards' pictures. */
export type TestArtName = (typeof TEST_ART_NAMES)[number];

const ART_BY_TEST: Readonly<Record<string, TestArtName>> = {
  archetypes: 'dial',
  'big-five': 'rays',
  values: 'path',
  professional: 'map',
};

/**
 * The picture of the test `key`: the dial of the twelve signs for the archetypes, the five rays for the Big Five, the
 * path under a star for values, and the map for the professional profile. A test with no picture of its own, such as
 * one added later, gets `null` and its card stays as it was.
 */
export function testArtFor(key: string): TestArtName | null {
  return Object.hasOwn(ART_BY_TEST, key) ? (ART_BY_TEST[key] ?? null) : null;
}

/** How the next card is marked: *Start here* before any test is begun, *Your next test* once one is. */
export type NextMark = 'start-here' | 'next';

/** The card the sun marks, by its place among the cards, and how. */
export interface NextCard {
  readonly index: number;
  readonly mark: NextMark;
}

/**
 * The next test to take: the first card, in the order they are taken, that isn't done. A test in progress counts, so
 * its *Continue* is the page's one primary action. `null` once every test is done (the interview's link is then the
 * primary action), and with no card.
 */
export function nextCard(cards: readonly { readonly state: TestState }[]): NextCard | null {
  const index = cards.findIndex((card) => card.state !== 'completed');
  if (index === -1) return null;
  const begun = cards.some((card) => card.state !== 'not_started');
  return { index, mark: begun ? 'next' : 'start-here' };
}
