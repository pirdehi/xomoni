import 'server-only';
// Your brand at a glance (#566) for a page: the brand book's access check (404 while the switch is off, sign-in when
// signed out), then the person's glance once their book is ready, its primary archetype the five tests' while they are
// on (#680). It never fails a page: a store's failure is logged and the page goes on without the card.
import { loadGlance } from '../application/glance';
import type { BrandGlance } from '../domain/glance';
import { BRAND_ROUTES } from '../domain/routes';
import { type BrandDeps, brandDeps, requireBrandSession } from './access';
import { type TestsV2Deps, testsV2Deps, testsV2Results } from './tests-v2';

/**
 * The person's brand at a glance, or null: before their book is ready, when it holds nothing to show, or when it
 * couldn't be read. `returnTo` is where a signed-out visitor comes back to after signing in.
 */
export async function brandGlanceData(
  returnTo: string = BRAND_ROUTES.journey,
  deps: BrandDeps = brandDeps,
  v2: TestsV2Deps = testsV2Deps,
): Promise<BrandGlance | null> {
  const { store } = await requireBrandSession(returnTo, deps);
  const result = await loadGlance(store, await testsV2Results(v2));
  if (result.ok) return result.value;
  console.error('brand: the glance could not load', result.problem, result.detail);
  return null;
}
