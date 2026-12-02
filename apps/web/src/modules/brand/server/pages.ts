import 'server-only';
// What each brand page reads on the server (#541), after the brand book's access check: My Brand Book's overview
// (#544), the start page, the tests' overview, a test in progress and a result. Each sends the person where they belong
// first: to the start page before consent to the current text, to a result once a test is finished, to the test while
// it isn't; a session that isn't theirs is the site's not-found page, the same as one that doesn't exist.
import { notFound, redirect } from 'next/navigation';
import {
  type BrandFailure,
  type Overview,
  type ResultView,
  loadOverview,
  loadProfile,
  loadResult,
  loadSession,
} from '../application/use-cases';
import { allTestsDone } from '../domain/history';
import { type Journey, journey } from '../domain/journey';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { BRAND_ROUTES, resultsPath, testPath } from '../domain/routes';
import type { TestSession } from '../domain/session';
import { type BrandProfile, hasCurrentConsent } from '../domain/start';
import { type BrandDeps, brandDeps, requireBrandSession } from './access';

/** A page's data, or the message to show when it couldn't be read. */
export type PageData<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

function couldNotLoad(page: string, failure: BrandFailure): PageData<never> {
  console.error(`brand: ${page} could not load`, failure.problem, failure.detail);
  return { ok: false, message: LOAD_FAILED_MESSAGE };
}

/**
 * My Brand Book's overview (#544): the person's journey from their stored stage, with the next step. Unlike the tests,
 * it opens before consent: a person who never started sees where the brand book begins.
 */
export async function overviewPageData(deps: BrandDeps = brandDeps): Promise<PageData<{ journey: Journey }>> {
  const { store } = await requireBrandSession(BRAND_ROUTES.root, deps);
  const result = await loadProfile(store);
  if (!result.ok) return couldNotLoad('overview', result);
  return { ok: true, data: { journey: journey(result.value) } };
}

/** The start page's data: the person's profile, if any, and whether they already agreed to the current consent. */
export async function startPageData(
  deps: BrandDeps = brandDeps,
): Promise<PageData<{ profile: BrandProfile | null; started: boolean }>> {
  const { store } = await requireBrandSession(BRAND_ROUTES.start, deps);
  const result = await loadProfile(store);
  if (!result.ok) return couldNotLoad('start', result);
  return { ok: true, data: { profile: result.value, started: hasCurrentConsent(result.value) } };
}

/** The tests' overview: one card per test, and whether all four are done. Before consent, the start page. */
export async function testsPageData(deps: BrandDeps = brandDeps): Promise<PageData<Overview & { allDone: boolean }>> {
  const { store } = await requireBrandSession(BRAND_ROUTES.tests, deps);
  const result = await loadOverview(store);
  if (!result.ok) return couldNotLoad('tests', result);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  return { ok: true, data: { ...result.value, allDone: allTestsDone(result.value.cards) } };
}

/**
 * A test in progress, to take or pick up where it stopped. Before consent, the start page; once finished, its result;
 * a session that isn't the person's, the not-found page.
 */
export async function testPageData(
  sessionId: string,
  deps: BrandDeps = brandDeps,
): Promise<PageData<{ session: TestSession }>> {
  const { store } = await requireBrandSession(testPath(sessionId), deps);
  const result = await loadSession(store, sessionId);
  if (!result.ok) return couldNotLoad('test', result);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  const { session } = result.value;
  if (!session) notFound();
  if (session.status === 'completed') redirect(resultsPath(session.id));
  return { ok: true, data: { session } };
}

/** A finished test's result, with the take before it. Still in progress, the test; not the person's, not found. */
export async function resultPageData(
  sessionId: string,
  deps: BrandDeps = brandDeps,
): Promise<PageData<ResultView & { session: TestSession }>> {
  const { store } = await requireBrandSession(resultsPath(sessionId), deps);
  const result = await loadResult(store, sessionId);
  if (!result.ok) return couldNotLoad('result', result);
  const { session, previous } = result.value;
  if (!session) notFound();
  if (session.status !== 'completed') redirect(testPath(session.id));
  return { ok: true, data: { session, previous } };
}
