import 'server-only';
// The five tests' server side (#617): the access check every page, action and route of theirs makes, what each page
// reads, and the work of their Server Actions, which `actions.ts` exposes. The switch first (the brand book's, then
// `BRAND_TESTS_V2`: off, the site's 404), then the session (to sign in and back, or to the code page first), then the
// brand book's consent (to the start page), then the five tests' own (#622: the overview asks for it; a test's page
// sends the person there). A test that isn't there is the site's not-found page. Nothing here takes a score.
import { notFound, redirect } from 'next/navigation';
import { currentViewer, requireViewer } from '@/modules/auth/server/session';
import { createServerSupabase } from '@/shared/supabase/server';
import { agreeToTestsV2, openSectionV2 } from '../application/consent-v2';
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
import { BRAND_PROBLEM_MESSAGES, type BrandProblem, LOAD_FAILED_MESSAGE } from '../domain/problems';
import { BRAND_ROUTES, testV2Path } from '../domain/routes';
import { type TestsConsentState, hasCurrentConsentV2 } from '../domain/consent-v2';
import type { TestsV2Switch } from '../domain/five-tests';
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
  return problem in TESTS_V2_PROBLEM_MESSAGES
    ? TESTS_V2_PROBLEM_MESSAGES[problem as keyof typeof TESTS_V2_PROBLEM_MESSAGES]
    : BRAND_PROBLEM_MESSAGES[problem as BrandProblem];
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

/**
 * The five tests' overview. Before the brand book's consent, the start page; before the five tests' own to the current
 * words, the overview's data still, which the page draws as their consent form (#622).
 */
export async function testsV2PageData(deps: TestsV2Deps = testsV2Deps): Promise<V2PageData<TestsV2Overview>> {
  const { viewer, store } = await requireTestsV2(BRAND_ROUTES.testsV2, deps);
  const result = await loadTestsV2(store, deps.access, viewer.id);
  if (!result.ok) return couldNotLoad('tests v2', result.problem, result.detail);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  return { ok: true, data: result.value };
}

/**
 * One of the five tests' pages. Before the brand book's consent, the start page; before the five tests' own, the
 * overview, which asks for it; a test that isn't there, the not-found page.
 */
export async function testV2PageData(key: string, deps: TestsV2Deps = testsV2Deps): Promise<V2PageData<TestV2Page>> {
  const { viewer, store } = await requireTestsV2(testV2Path(key), deps);
  const result = await loadTestV2(store, deps.access, viewer.id, key);
  if (!result.ok) return couldNotLoad('test v2', result.problem, result.detail);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  if (!hasCurrentConsentV2(result.value.consents, 'tests')) redirect(BRAND_ROUTES.testsV2);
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

/**
 * Where the person's tests are (#635): the five tests' overview while they are on, else the four's. Where the brand
 * pages send a person whose tests aren't done yet, such as the interview's page before them (#542).
 */
export function testsHomePath(deps: Pick<TestsV2Deps, 'on'> = testsV2Deps): string {
  return deps.on() ? BRAND_ROUTES.testsV2 : BRAND_ROUTES.tests;
}

/**
 * The five tests' switch as the brand pages read it (#635): `on`, `sample` (their synthetic sample only) or `off`.
 */
export function testsV2Switch(deps: Pick<TestsV2Deps, 'on' | 'sample'> = testsV2Deps): TestsV2Switch {
  return deps.on() ? 'on' : deps.sample() ? 'sample' : 'off';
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
  if (problem === 'tests_consent_required') redirect(BRAND_ROUTES.testsV2);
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

/** Agrees to the five tests from the form (#622), then opens their overview. */
export async function agreeToTestsV2Work(
  fields: Readonly<Record<string, unknown>>,
  deps: TestsV2Deps = testsV2Deps,
): Promise<TestsConsentState> {
  const { store } = await requireTestsV2(BRAND_ROUTES.testsV2, deps);
  const result = await agreeToTestsV2(store, fields);
  if (!result.ok) {
    if ('fields' in result && result.fields) return { fields: result.fields };
    return refusal(result.problem, 'agree to tests v2', result.detail);
  }
  redirect(BRAND_ROUTES.testsV2);
}

/**
 * Gives the consents an opt-in section needs (#622): the mood checks' when `moodAgreed` and not given yet, then the
 * section's own. The page saves the section's opt-in once this says nothing went wrong.
 */
export async function openSectionV2Work(
  testKey: unknown,
  sectionKey: unknown,
  moodAgreed: unknown,
  deps: TestsV2Deps = testsV2Deps,
): Promise<TestV2ActionState> {
  const { store } = await requireTestsV2(BRAND_ROUTES.testsV2, deps);
  const result = await openSectionV2(store, testKey, sectionKey, moodAgreed);
  if (!result.ok) return refusal(result.problem, 'open section v2', result.detail);
  return {};
}
