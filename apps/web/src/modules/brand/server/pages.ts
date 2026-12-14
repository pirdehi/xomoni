import 'server-only';
// What each brand page reads on the server (#541), after the brand book's access check: the brand roadmap, home (#565,
// before it My Brand Book's overview, #544), the start page, the tests' overview, a test in progress and a result. Each sends the person where they belong
// first: to the start page before consent to the current text, to a result once a test is finished, to the test while
// it isn't; a session that isn't theirs is the site's not-found page, the same as one that doesn't exist.
//
// The interview and the analyses (#542): the interview once the tests are done (before them, the tests), the analyses
// once an interview is finished (before it, the interview), and one analysis, the person's own or not found. While the
// five tests are on (#635), the roadmap, the interview and the analyses read them: the tests are done once each of the
// five has a finished level (or the four first tests were done), the tests before them are the five's, and the
// analyses list every result too. The coach (#546) once the person agreed, at any stage after it.
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { type AnalysesPage, loadAnalyses, loadAnalysis } from '../application/analyses';
import type { BrandAi } from '../application/ports';
import { type CoachPage, loadCoach } from '../application/coach';
import { type InterviewPage, loadInterview } from '../application/interview';
import { type RoadmapRead, loadRoadmap } from '../application/roadmap';
import {
  type BrandFailure,
  type Overview,
  type ResultView,
  loadOverview,
  loadProfile,
  loadResult,
  loadSession,
} from '../application/use-cases';
import type { AnalysisRecord } from '../domain/analyses';
import { allTestsDone } from '../domain/history';
import { JOURNEY_SEEN_COOKIE, type JourneyPosition, parsePosition } from '../domain/journey-map';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { BRAND_ROUTES, analysisPath, resultsPath, testPath } from '../domain/routes';
import type { TestSession } from '../domain/session';
import { type BrandProfile, hasCurrentConsent } from '../domain/start';
import { type BrandDeps, brandDeps, requireBrandSession } from './access';
import { brandAi } from './ai';
import { type TestsV2Deps, testsHomePath, testsV2Deps, testsV2Results, testsV2Switch } from './tests-v2';

/** A page's data, or the message to show when it couldn't be read. */
export type PageData<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

function couldNotLoad(page: string, failure: BrandFailure): PageData<never> {
  console.error(`brand: ${page} could not load`, failure.problem, failure.detail);
  return { ok: false, message: LOAD_FAILED_MESSAGE };
}

/**
 * Where the traveller was last seen on Your journey's map in this browser (#736), from its cookie; null on a first visit,
 * or for a value this build doesn't write.
 */
export async function journeySeen(): Promise<JourneyPosition | null> {
  return parsePosition((await cookies()).get(JOURNEY_SEEN_COOKIE)?.value);
}

/**
 * Your journey, home after sign-in (#565, the brand roadmap until #736): every step from the person's stored stage,
 * their tests and analyses, and the one button for the step to do now; while the five tests are on, the five with their
 * takes (#635), and while they are `sample`, the way to their sample. Like the old overview, it opens before consent: a
 * person who never started sees the whole way first. A part other than the profile that can't be read is logged and
 * left out. With it, where the traveller was last seen in this browser, so the map moves only as far as they came.
 */
export async function roadmapPageData(
  deps: BrandDeps = brandDeps,
  v2: TestsV2Deps = testsV2Deps,
): Promise<PageData<Pick<RoadmapRead, 'roadmap' | 'incomplete'> & { seen: JourneyPosition | null }>> {
  const { store } = await requireBrandSession(BRAND_ROUTES.root, deps);
  const testsSwitch = testsV2Switch(v2);
  const result = await loadRoadmap(store, {
    testsSwitch,
    ...(testsSwitch === 'on' ? { store: await v2.store() } : {}),
  });
  if (!result.ok) return couldNotLoad('roadmap', result);
  for (const failure of result.value.failures)
    console.error('brand: part of the roadmap could not load', failure.problem, failure.detail);
  return {
    ok: true,
    data: { roadmap: result.value.roadmap, incomplete: result.value.incomplete, seen: await journeySeen() },
  };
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

/**
 * The interview: the latest interview, whether a retake is allowed, how many came before, and where *Finish later*
 * goes (`testsHref`: the five tests while they are on, #680, else the four's page). Before consent, the start page;
 * before the tests are done (the five while they are on, #635, or the four), the tests.
 */
export async function interviewPageData(
  deps: BrandDeps = brandDeps,
  v2: TestsV2Deps = testsV2Deps,
): Promise<PageData<InterviewPage & { readonly testsHref: string }>> {
  const { store } = await requireBrandSession(BRAND_ROUTES.interview, deps);
  const result = await loadInterview(store, await testsV2Results(v2));
  if (!result.ok) return couldNotLoad('interview', result);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  if (!result.value.testsDone) redirect(testsHomePath(v2));
  return { ok: true, data: { ...result.value, testsHref: testsHomePath(v2) } };
}

/**
 * The analyses: one card per analysis with every earlier one, and what is out of date; while the five tests are on,
 * every test result too (#635). Before consent, the start page; before the tests (the five while they are on, or the
 * four), the tests; before a finished interview, the interview (#542).
 */
export async function analysesPageData(
  deps: BrandDeps = brandDeps,
  v2: TestsV2Deps = testsV2Deps,
): Promise<PageData<AnalysesPage>> {
  const { store } = await requireBrandSession(BRAND_ROUTES.analyses, deps);
  const result = await loadAnalyses(store, await testsV2Results(v2));
  if (!result.ok) return couldNotLoad('analyses', result);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  if (!result.value.testsDone) redirect(testsHomePath(v2));
  if (!result.value.interviewDone) redirect(BRAND_ROUTES.interview);
  return { ok: true, data: result.value };
}

/** One of the person's analyses, read-only; another person's, or one that doesn't exist, is the not-found page. */
export async function analysisPageData(
  analysisId: string,
  deps: BrandDeps = brandDeps,
): Promise<PageData<{ analysis: AnalysisRecord }>> {
  const { store } = await requireBrandSession(analysisPath(analysisId), deps);
  const result = await loadAnalysis(store, analysisId);
  if (!result.ok) return couldNotLoad('analysis', result);
  if (!result.value) notFound();
  return { ok: true, data: { analysis: result.value } };
}

/**
 * The coach: the conversation so far, the questions left today, and where the journey goes next for better answers,
 * on the five tests while they are on (#680). Before consent, the start page; after it, at any stage.
 */
export async function coachPageData(
  deps: BrandDeps = brandDeps,
  ai: BrandAi = brandAi,
  v2: TestsV2Deps = testsV2Deps,
): Promise<PageData<CoachPage>> {
  const { store } = await requireBrandSession(BRAND_ROUTES.coach, deps);
  const result = await loadCoach(store, ai, await testsV2Results(v2));
  if (!result.ok) return couldNotLoad('coach', result);
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  return { ok: true, data: result.value };
}
