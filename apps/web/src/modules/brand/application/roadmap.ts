// Your brand roadmap's reads (#565), as the signed-in person: their profile, which the roadmap can't do without, then
// their tests, their analyses and, once the book is ready, the archetype test's latest result for the primary archetype.
// The roadmap is home after sign-in, so anything but the profile that can't be read is left out and said, never a
// failed page: a step shows without its sub-steps rather than with wrong ones. While the five tests are on (#635), it
// reads them too, each with the person's latest take, through the five tests' store, and, once the book is ready, the
// archetype and shadow test's lead as the primary archetype, before the four's (#680).
import { type FiveTestRead, type TestsV2Switch, fiveTestsDone } from '../domain/five-tests';
import { testCards } from '../domain/history';
import { BUILT_PAGES, FOUR_TESTS, journey } from '../domain/journey';
import { fivePrimaryArchetype, shownPrimaryArchetype } from '../domain/primary-archetype';
import { type Archetype, type Roadmap, latestArchetypeTake, primaryArchetype, roadmap } from '../domain/roadmap';
import type { BrandStore } from './ports';
import { finishedTestV2 } from './results-v2';
import type { TestsV2Store } from './tests-v2';
import { type BrandFailure, type BrandResult, guard, loadProfile, ok } from './use-cases';

/**
 * The five tests on the roadmap (#635): the switch, and while it is `on`, the store that reads them as the person.
 * Without it, the switch is off and the roadmap is the four tests'.
 */
export interface RoadmapTestsV2 {
  readonly testsSwitch: TestsV2Switch;
  /**
   * The five tests' listing and the person's take of each, and their finished results (`resultInput`, for the primary
   * archetype once the book is ready, #680); read only while the switch is `on`.
   */
  readonly store?: Pick<TestsV2Store, 'tests' | 'myTest'> & Partial<Pick<TestsV2Store, 'resultInput'>>;
}

/** The roadmap, and what couldn't be read for it (each left out of the page). */
export interface RoadmapRead {
  readonly roadmap: Roadmap;
  /** Whether a part couldn't be read: the page says so, and offers to load it again. */
  readonly incomplete: boolean;
  /** Each part that couldn't be read, with why, for the server's logs. */
  readonly failures: readonly BrandFailure[];
}

/** Runs one read with `guard`, giving its value or null and keeping its failure. */
async function optional<T>(read: () => Promise<T>, failures: BrandFailure[]): Promise<T | null> {
  const result: BrandResult<T> = await guard(async () => ok(await read()));
  if (result.ok) return result.value;
  failures.push(result);
  return null;
}

/** The five tests, each with the person's latest take of it, in the order they are taken (#635). */
export async function readFiveTests(store: Pick<TestsV2Store, 'tests' | 'myTest'>): Promise<FiveTestRead[]> {
  const listings = await store.tests();
  const tests = await Promise.all(listings.map((listing) => store.myTest(listing.key)));
  return listings.map((listing, index) => ({ listing, test: tests[index] ?? null }));
}

/**
 * The person's roadmap. Their profile first: without it there is no roadmap, and the failure is returned. Then, side by
 * side, the active tests with every take, the analyses and, while the five tests are on (`v2`), the five with the
 * person's takes; once the book is ready, the primary archetype: the archetype and shadow test's lead, while the five
 * are on and a level of it is finished (#680), else the latest archetype take's.
 */
export async function loadRoadmap(
  store: BrandStore,
  v2: RoadmapTestsV2 = { testsSwitch: 'off' },
): Promise<BrandResult<RoadmapRead>> {
  const profile = await loadProfile(store);
  if (!profile.ok) return profile;
  const failures: BrandFailure[] = [];
  const five = v2.testsSwitch === 'on' && v2.store !== undefined;
  const fiveStore = v2.store;
  const [instruments, records, analyses, testsV2] = await Promise.all([
    optional(() => store.activeInstruments(), failures),
    optional(() => store.tests(), failures),
    optional(() => store.analyses(), failures),
    five && fiveStore ? optional(() => readFiveTests(fiveStore), failures) : Promise.resolve(null),
  ]);
  const of = journey(
    profile.value,
    BUILT_PAGES,
    five ? { five: true, fiveDone: testsV2 !== null && fiveTestsDone(testsV2) } : FOUR_TESTS,
  );
  const cards = instruments && records ? testCards(instruments, records) : null;
  const results = five && fiveStore?.resultInput ? { resultInput: fiveStore.resultInput.bind(fiveStore) } : null;
  const fivePrimary =
    of.complete && results ? fivePrimaryArchetype(await finishedTestV2(results, 'archetype-shadow')) : null;
  const take = of.complete && !fivePrimary ? latestArchetypeTake(cards) : null;
  const fourPrimary = take ? primaryArchetype(await optional(() => store.session(take), failures)) : null;
  const primary: Archetype | null = shownPrimaryArchetype(fivePrimary, fourPrimary);
  return ok({
    roadmap: roadmap(of, { cards, analyses, primary, testsV2, testsSwitch: v2.testsSwitch }),
    incomplete: failures.length > 0,
    failures,
  });
}
