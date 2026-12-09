import 'server-only';
// The five tests' server side (#617): the access check every page, action and route of theirs makes, what each page
// reads, and the work of their Server Actions, which `actions.ts` exposes. The switch first (the brand book's, then
// `BRAND_TESTS_V2`: off, the site's 404), then the session (to sign in and back, or to the code page first), then the
// consent (to the start page). A test that isn't there is the site's not-found page. Nothing here takes a score.
import { notFound, redirect } from 'next/navigation';
import { currentViewer, requireViewer } from '@/modules/auth/server/session';
import { createServerSupabase } from '@/shared/supabase/server';
import {
  type AdvancedAccessPort,
  type TestV2Page,
  type TestsV2Overview,
  type TestsV2Problem,
  type TestsV2Store,
  TESTS_V2_PROBLEM_MESSAGES,
  beginTestV2,
  continueAdvancedV2,
  finishLevelV2,
  loadTestV2,
  loadTestsV2,
} from '../application/tests-v2';
import { BRAND_PROBLEM_MESSAGES, LOAD_FAILED_MESSAGE } from '../domain/problems';
import { BRAND_ROUTES, testV2Path } from '../domain/routes';
import { hasCurrentConsent } from '../domain/start';
import { createSupabaseTestsV2Store } from '../infrastructure/supabase-tests-v2-store';
import type { BrandViewer } from './access';
import { advancedAccess } from './advanced-access';
import { brandBookActive } from './flag';
import { testsV2On, testsV2SampleOn } from './tests-v2-flag';

/** What the five tests' pages, actions and route need from the request; tests replace them. */
export interface TestsV2Deps {
  /** Whether the brand book is on for this request. */
  readonly active: () => Promise<boolean>;
  /** Whether the five tests are on (`BRAND_TESTS_V2=on`). */
  readonly on: () => boolean;
  /** Whether their sample shows (`on` or `sample`). */
  readonly sample: () => boolean;
  /** The signed-in person, or a redirect (auth's `requireViewer`). */
  readonly requireViewer: (returnTo: string) => Promise<BrandViewer>;
  /** The signed-in person, or null; for the route, which answers 401. */
  readonly currentViewer: () => Promise<BrandViewer | null>;
  /** The store, as the signed-in person. */
  readonly store: () => Promise<TestsV2Store>;
  /** The paid level's port (#620; until then a stub that says `active` for everyone: payment comes last). */
  readonly access: AdvancedAccessPort;
}

/** The request's own. */
export const testsV2Deps: TestsV2Deps = {
  active: brandBookActive,
  /** `BRAND_TESTS_V2=on`. */
  on: () => testsV2On(),
  /** `BRAND_TESTS_V2=on` or `sample` (unset on a preview deployment). */
  sample: () => testsV2SampleOn(),
  requireViewer,
  currentViewer,
  /** The store on the request's Supabase session. */
  store: async () => createSupabaseTestsV2Store(await createServerSupabase()),
  access: advancedAccess,
};

/** The words for a v2 problem. */
export function testsV2Message(problem: TestsV2Problem): string {
  return problem === 'advanced_locked' ? TESTS_V2_PROBLEM_MESSAGES.advanced_locked : BRAND_PROBLEM_MESSAGES[problem];
}

/**
 * The five tests' access check: the site's 404 while the brand book or the five tests are off for this request, then
 * the session, returning to `returnTo`.
 */
export async function requireTestsV2(
  returnTo: string,
  deps: TestsV2Deps = testsV2Deps,
): Promise<{ viewer: BrandViewer; store: TestsV2Store }> {
  if (!deps.on() || !(await deps.active())) notFound();
  const viewer = await deps.requireViewer(returnTo);
  return { viewer, store: await deps.store() };
}

/** A page's data, or the message to show when it couldn't be read. */
export type V2PageData<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

function couldNotLoad(page: string, problem: TestsV2Problem, detail?: string): V2PageData<never> {
  console.error(`brand: ${page} could not load`, problem, detail);
  return { ok: false, message: LOAD_FAILED_MESSAGE };
}

/** The five tests' overview. Before consent, the start page. */
export async function testsV2PageData(deps: TestsV2Deps = testsV2Deps): Promise<V2PageData<TestsV2Overview>> {
  const { viewer, store } = await requireTestsV2(BRAND_ROUTES.testsV2, deps);
  const result = await loadTestsV2(store, deps.access, viewer.id);
  if (!result.ok) return couldNotLoad('tests v2', result.problem, result.detail);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  return { ok: true, data: result.value };
}

/** One of the five tests' pages. Before consent, the start page; a test that isn't there, the not-found page. */
export async function testV2PageData(key: string, deps: TestsV2Deps = testsV2Deps): Promise<V2PageData<TestV2Page>> {
  const { viewer, store } = await requireTestsV2(testV2Path(key), deps);
  const result = await loadTestV2(store, deps.access, viewer.id, key);
  if (!result.ok) return couldNotLoad('test v2', result.problem, result.detail);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  if (!result.value.test) notFound();
  return { ok: true, data: result.value };
}

/**
 * The five tests' results reader for the brand book's sections and the coach (#621): the store as the person while
 * the five tests are on, else nothing, so the book reads only the four tests' scores.
 */
export async function testsV2Results(
  deps: TestsV2Deps = testsV2Deps,
): Promise<Pick<TestsV2Store, 'resultInput'> | undefined> {
  return deps.on() ? deps.store() : undefined;
}

/** The sample's check: the brand book on for this request, and the sample or the tests on; else the site's 404. */
export async function requireTestsV2Sample(deps: TestsV2Deps = testsV2Deps): Promise<void> {
  if (!deps.sample() || !(await deps.active())) notFound();
  await deps.requireViewer(BRAND_ROUTES.testsV2Sample);
}

/** What a v2 test's button gets back when it didn't go on: a message safe to show. */
export interface TestV2ActionState {
  readonly error?: string;
  readonly problem?: TestsV2Problem;
}

function refusal(problem: TestsV2Problem, action: string, detail?: string): TestV2ActionState {
  if (problem === 'consent_required') redirect(BRAND_ROUTES.start);
  if (problem === 'failed') console.error(`brand: ${action} failed`, detail);
  return { error: testsV2Message(problem), problem };
}

/** Starts the test `key` at basic (or picks up its take), then opens its page. */
export async function startTestV2Work(key: unknown, deps: TestsV2Deps = testsV2Deps): Promise<TestV2ActionState> {
  const { store } = await requireTestsV2(BRAND_ROUTES.testsV2, deps);
  const result = await beginTestV2(store, key);
  if (!result.ok) return refusal(result.problem, 'start test v2', result.detail);
  redirect(testV2Path(String(key)));
}

/** Finishes the level the take `sessionId` of `key` is at, then opens the test's page again, which says it is done. */
export async function finishTestV2Work(
  key: unknown,
  sessionId: unknown,
  deps: TestsV2Deps = testsV2Deps,
): Promise<TestV2ActionState> {
  const { store } = await requireTestsV2(BRAND_ROUTES.testsV2, deps);
  const result = await finishLevelV2(store, key, sessionId);
  if (!result.ok) return refusal(result.problem, 'finish test v2', result.detail);
  redirect(testV2Path(String(key)));
}

/** Continues the finished basic take to advanced, while the access port says `active`; then its page. */
export async function continueAdvancedWork(
  key: unknown,
  sessionId: unknown,
  deps: TestsV2Deps = testsV2Deps,
): Promise<TestV2ActionState> {
  const { viewer, store } = await requireTestsV2(BRAND_ROUTES.testsV2, deps);
  const result = await continueAdvancedV2({ store, access: deps.access }, viewer.id, key, sessionId);
  if (!result.ok) return refusal(result.problem, 'continue to advanced', result.detail);
  redirect(testV2Path(String(key)));
}
