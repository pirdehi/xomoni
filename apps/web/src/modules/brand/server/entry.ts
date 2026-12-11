import 'server-only';
// What the dashboard shows of the brand book (#544): while the switch is on, its menus brand first (#565) and, on
// its Overview, a card with the person's next step, until their brand book is ready. While it is off, nothing: the
// dashboard is exactly what it was. The dashboard never fails because of the brand book: a profile it can't read only
// leaves the card out. While the five tests are on (#635), the card's tests step is the five's, read only while the
// tests are the step to do now; the five unreadable leave the step as it is.
import { readFiveTests } from '../application/roadmap';
import { loadProfile } from '../application/use-cases';
import { fiveTestsDone } from '../domain/five-tests';
import { BUILT_PAGES, type BrandCard, FOUR_TESTS, brandCard, journey } from '../domain/journey';
import type { BrandProfile } from '../domain/start';
import { type BrandDeps, brandDeps } from './access';
import { type TestsV2Deps, testsV2Deps } from './tests-v2';

/** The brand book on the dashboard: off, or on with the Overview's card (null when there is none to show). */
export type BrandOnDashboard = { readonly active: false } | { readonly active: true; readonly card: BrandCard | null };

/** Whether each of the five tests has a finished level, read only while they are the step to do now (#635). */
async function fiveDone(profile: BrandProfile | null, v2: TestsV2Deps): Promise<boolean> {
  if (journey(profile, BUILT_PAGES, { five: true, fiveDone: false }).next.step !== 'tests') return false;
  try {
    return fiveTestsDone(await readFiveTests(await v2.store()));
  } catch (error) {
    console.error(
      'brand: the dashboard’s card could not read the five tests',
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/**
 * The brand book on the dashboard for this request. `withCard` is true on the Overview, the only place with the card;
 * elsewhere nothing is read but the switch. The person is already signed in: the dashboard checked the session.
 */
export async function brandOnDashboard(
  withCard: boolean,
  deps: BrandDeps = brandDeps,
  v2: TestsV2Deps = testsV2Deps,
): Promise<BrandOnDashboard> {
  if (!(await deps.active())) return { active: false };
  if (!withCard) return { active: true, card: null };
  const read = await loadProfile(await deps.store());
  if (!read.ok) {
    console.error('brand: the dashboard’s card could not load', read.problem, read.detail);
    return { active: true, card: null };
  }
  const tests = v2.on() ? { five: true, fiveDone: await fiveDone(read.value, v2) } : FOUR_TESTS;
  return { active: true, card: brandCard(journey(read.value, BUILT_PAGES, tests)) };
}
