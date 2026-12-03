// Your brand roadmap's reads (#565), as the signed-in person: their profile, which the roadmap can't do without, then
// their tests, their analyses and, once the book is ready, the archetype test's latest result for the primary archetype.
// The roadmap is home after sign-in, so anything but the profile that can't be read is left out and said, never a
// failed page: a step shows without its sub-steps rather than with wrong ones.
import { testCards } from '../domain/history';
import { journey } from '../domain/journey';
import { type Archetype, type Roadmap, latestArchetypeTake, primaryArchetype, roadmap } from '../domain/roadmap';
import type { BrandStore } from './ports';
import { type BrandFailure, type BrandResult, guard, loadProfile, ok } from './use-cases';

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

/**
 * The person's roadmap. Their profile first: without it there is no roadmap, and the failure is returned. Then, side by
 * side, the active tests with every take, and the analyses; once the book is ready, the latest archetype take, whose
 * result names the primary archetype.
 */
export async function loadRoadmap(store: BrandStore): Promise<BrandResult<RoadmapRead>> {
  const profile = await loadProfile(store);
  if (!profile.ok) return profile;
  const of = journey(profile.value);
  const failures: BrandFailure[] = [];
  const [instruments, records, analyses] = await Promise.all([
    optional(() => store.activeInstruments(), failures),
    optional(() => store.tests(), failures),
    optional(() => store.analyses(), failures),
  ]);
  const cards = instruments && records ? testCards(instruments, records) : null;
  const take = of.complete ? latestArchetypeTake(cards) : null;
  const primary: Archetype | null = take ? primaryArchetype(await optional(() => store.session(take), failures)) : null;
  return ok({
    roadmap: roadmap(of, { cards, analyses, primary }),
    incomplete: failures.length > 0,
    failures,
  });
}
