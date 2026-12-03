// Your brand at a glance (#566), read for the person once their book is ready: their profile (the goal and the
// stage), their book's current version, and their archetype inventory's latest result, whose instrument names the
// primary archetype. Read as the person, so it is only ever their own. Before the book is ready, nothing is read past
// the profile and there is no card.
import { latestTakes } from '../domain/ai-input';
import { type BrandGlance, brandGlance } from '../domain/glance';
import { isLikertScores } from '../domain/session';
import { isBrandStage, stageRank } from '../domain/stages';
import type { BrandProfile } from '../domain/start';
import type { BrandStore } from './ports';
import { type BrandResult, guard, ok } from './use-cases';

/** Whether a profile's book is ready: `book_ready` or later. */
export function bookReady(profile: BrandProfile | null): boolean {
  return profile !== null && isBrandStage(profile.stage) && stageRank(profile.stage) >= stageRank('book_ready');
}

/**
 * The primary archetype's name from the person's latest finished archetype inventory, as its own version names it;
 * null when there is none, it has no primary, or its session can't be read.
 */
async function primaryArchetypeName(store: BrandStore): Promise<string | null> {
  const take = latestTakes(await store.tests()).archetypes;
  const primary = take && isLikertScores(take.scores) ? take.scores.primary : undefined;
  if (!take || primary === undefined) return null;
  const session = await store.session(take.id);
  if (session?.instrument.kind !== 'likert') return null;
  return session.instrument.dimensions.find((dimension) => dimension.key === primary)?.name ?? null;
}

/**
 * The person's brand at a glance: null before their book is ready, or when its current version holds nothing to
 * show. A store's failure is the problem, for the page to leave the card out.
 */
export async function loadGlance(store: BrandStore): Promise<BrandResult<BrandGlance | null>> {
  return guard(async () => {
    const profile = await store.profile();
    if (!bookReady(profile)) return ok(null);
    const [sections, primaryArchetype] = await Promise.all([store.currentBook(), primaryArchetypeName(store)]);
    return ok(brandGlance({ sections, goal: profile?.goal ?? null, primaryArchetype }));
  });
}
