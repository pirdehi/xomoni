// The primary archetype the brand pages show once the book is ready (#680): the brand glance's card (#566) and the
// roadmap's glance (#565). While the five tests are on, the archetype and shadow test's lead (#617, #621), once a level
// of it is finished, as its results page and the brand AI name it; else, and for people who took only the four first
// tests, their archetype inventory's primary. The five's come first, as everywhere the two sets meet (My Analyses'
// results list, the brand AI's knowledge lookup): they are the newer. Pure.
import type { Archetype } from './roadmap';
import type { ResultInputV2, TestResultV2 } from './results-v2';

/**
 * The primary archetype of a finished level of the archetype and shadow test: its lead's dimension, with the name and
 * description the version taken gives it. Null for none, another test, a result that couldn't be scored, or a lead the
 * test doesn't name.
 */
export function fivePrimaryArchetype(
  finished: { readonly input: ResultInputV2; readonly result: TestResultV2 } | null,
): Archetype | null {
  const outcome = finished?.result.outcome;
  if (!finished || outcome?.test !== 'archetype-shadow' || outcome.archetypes.status !== 'scored') return null;
  const key = outcome.archetypes.lead.primary;
  const dimension = finished.input.instrument.dimensions.find((one) => one.key === key);
  return dimension ? { name: dimension.name, description: dimension.description } : null;
}

/** The primary archetype to show: the five tests' when there is one, else the four first tests'. */
export function shownPrimaryArchetype(five: Archetype | null, four: Archetype | null): Archetype | null {
  return five ?? four;
}
