// Your brand at a glance (#566), read for the person once their book is ready: their profile (the goal and the
// stage), their book's current version, and their primary archetype: while the five tests are on, the archetype and
// shadow test's lead once a level of it is finished (#680), else their archetype inventory's latest result, whose
// instrument names it (`domain/primary-archetype.ts`). Read as the person, so it is only ever their own. Before the
// book is ready, nothing is read past the profile and there is no card.
import { latestTakes } from '../domain/ai-input';
import { type BrandGlance, brandGlance } from '../domain/glance';
import { fivePrimaryArchetype, shownPrimaryArchetype } from '../domain/primary-archetype';
import type { Archetype } from '../domain/roadmap';
import { isLikertScores } from '../domain/session';
import { isBrandStage, stageRank } from '../domain/stages';
import type { BrandProfile } from '../domain/start';
import type { BrandStore } from './ports';
import { finishedTestV2 } from './results-v2';
import type { TestsV2Store } from './tests-v2';
import { type BrandResult, guard, ok } from './use-cases';

/** Whether a profile's book is ready: `book_ready` or later. */
export function bookReady(profile: BrandProfile | null): boolean {
  return profile !== null && isBrandStage(profile.stage) && stageRank(profile.stage) >= stageRank('book_ready');
}

/**
 * The primary archetype's name from the person's latest finished archetype inventory, as its own version names it;
 * null when there is none, it has no primary, or its session can't be read.
 */
async function fourPrimary(store: BrandStore): Promise<Archetype | null> {
  const take = latestTakes(await store.tests()).archetypes;
  const primary = take && isLikertScores(take.scores) ? take.scores.primary : undefined;
  if (!take || primary === undefined) return null;
  const session = await store.session(take.id);
  if (session?.instrument.kind !== 'likert') return null;
  const dimension = session.instrument.dimensions.find((one) => one.key === primary);
  return dimension ? { name: dimension.name, description: dimension.description } : null;
}

/**
 * The primary archetype's name to show: with `results` (the five tests' store, given only while they are on), the
 * archetype and shadow test's lead once a level of it is finished; else, or before, the four first tests'.
 */
async function primaryArchetypeName(
  store: BrandStore,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<string | null> {
  const five = results ? fivePrimaryArchetype(await finishedTestV2(results, 'archetype-shadow')) : null;
  const four = five ? null : await fourPrimary(store);
  return shownPrimaryArchetype(five, four)?.name ?? null;
}

/**
 * The person's brand at a glance: null before their book is ready, or when its current version holds nothing to
 * show. With `results` (the five tests' store, given only while `BRAND_TESTS_V2` is on, #680), the primary archetype
 * is the five tests' when the person has it. A store's failure is the problem, for the page to leave the card out.
 */
export async function loadGlance(
  store: BrandStore,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BrandResult<BrandGlance | null>> {
  return guard(async () => {
    const profile = await store.profile();
    if (!bookReady(profile)) return ok(null);
    const [sections, primaryArchetype] = await Promise.all([store.currentBook(), primaryArchetypeName(store, results)]);
    return ok(brandGlance({ sections, goal: profile?.goal ?? null, primaryArchetype }));
  });
}
