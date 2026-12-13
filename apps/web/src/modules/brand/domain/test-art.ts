// The tests' overviews in Sky material (#690, #712): which painted picture each test's card carries, on the four tests'
// page and on the five's, and which card is the next one to take, the one the sun marks and the only one whose action is
// primary. Pure.
import type { TestState } from './history';

/**
 * The cards' pictures: the four the founder chose for the four tests (2026-12-13), and the mirror for the five tests'
 * brand perception (#712).
 */
export const TEST_ART_NAMES = ['dial', 'rays', 'path', 'map', 'mirror'] as const;

/** One of the cards' pictures. */
export type TestArtName = (typeof TEST_ART_NAMES)[number];

const ART_BY_TEST: Readonly<Record<string, TestArtName>> = {
  archetypes: 'dial',
  'big-five': 'rays',
  values: 'path',
  professional: 'map',
  // The five tests (#712): each takes the picture of the test it grew from; brand perception, other people's view, the
  // mirror.
  personality: 'rays',
  'values-why': 'path',
  'strengths-career': 'map',
  'archetype-shadow': 'dial',
  'brand-perception': 'mirror',
};

/**
 * The picture of the test `key`: the dial of the twelve signs for the archetypes (and archetype and shadow), the five
 * rays for the Big Five (and personality), the path under a star for values (and values and the why), the map for the
 * professional profile (and strengths and career), and the mirror for brand perception. A test with no picture of its
 * own, such as one added later, gets `null` and its card stays as it was.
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
