import 'server-only';
// The five tests' reports in the brand AI's words, on the server (#636, ADR-0070): the words a results page shows when
// it opens (kept ones that still fit the report, read with no call), and the work of the Server Action the page calls
// when there are none, behind the five tests' switch and the session like the page itself. The person's rate limit
// on brand AI requests and one write at a time per person and test stand before the gateway's daily budget.
import { createServerSupabase } from '@/shared/supabase/server';
import {
  type NarrativeView,
  type NarrativeWriteDeps,
  narrativeView,
  writeNarrative,
} from '../application/report-narrative-v2';
import type { ResultsV2Page } from '../application/results-v2';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem, isAiProblem } from '../domain/problems';
import type { ReportNarrative } from '../domain/report-narrative-v2';
import { isTestKey } from '../domain/instrument-v2';
import { BRAND_ROUTES, testV2ResultsPath } from '../domain/routes';
import { createSupabaseNarrativeStore, sha256Hex } from '../infrastructure/supabase-narrative-store';
import { aiLimiter, brandOnce } from './limits';
import { reportAi } from './report-ai';
import { requestRaterRound } from './results-v2';
import { type TestsV2Deps, requireTestsV2, testsV2Deps } from './tests-v2';

/** The narratives' store on the request's session. */
const requestNarratives = async () => createSupabaseNarrativeStore(await createServerSupabase());

/**
 * The words of a results page's report: kept ones that still fit, and whether the page asks for words when it opens.
 * Only for the report compared with everyone (`group` null): the words are written from it, and a group changes its
 * bands and percentiles. Nothing before a level is finished.
 */
export async function resultsNarrative(page: ResultsV2Page, group: string | null): Promise<NarrativeView> {
  if (group !== null || !page.result || !page.report) return { narrative: null, write: false };
  return narrativeView({ narratives: await requestNarratives(), digest: sha256Hex }, page.result, page.report);
}

/** What the page gets back from asking for its report's words: the words, or a problem and a message safe to show. */
export interface NarrativeActionState {
  /** The words; null when the report has nothing to write from. */
  readonly narrative?: ReportNarrative | null;
  readonly error?: string;
  /** Why, for the page to offer *Try again* when it may pass (the brand AI's own problems). */
  readonly problem?: BrandProblem;
}

/** The request's own: the store as the person, the raters' round, the brand AI, the limits and the digest. */
async function requestDeps(deps: TestsV2Deps, key: string): Promise<{ userId: string; work: NarrativeWriteDeps }> {
  const { viewer, store } = await requireTestsV2(isTestKey(key) ? testV2ResultsPath(key) : BRAND_ROUTES.testsV2, deps);
  return {
    userId: viewer.id,
    work: {
      results: store,
      raters: requestRaterRound,
      narratives: await requestNarratives(),
      ai: reportAi,
      allow: aiLimiter,
      once: brandOnce,
      digest: sha256Hex,
    },
  };
}

/**
 * Writes the words of the signed-in person's report of `key` (untrusted), or gives back the kept ones that still fit.
 * A problem comes back with its message, logged when it is the brand AI's or unexpected (never any text the person or
 * the model wrote); the page keeps the report as it is.
 */
export async function writeReportNarrativeWork(
  key: unknown,
  deps: TestsV2Deps = testsV2Deps,
): Promise<NarrativeActionState> {
  const { userId, work } = await requestDeps(deps, typeof key === 'string' ? key : '');
  const result = await writeNarrative(work, userId, key);
  if (result.ok) return { narrative: result.value };
  if (result.problem === 'failed' || isAiProblem(result.problem))
    console.error('brand: write report narrative failed', result.problem, result.detail);
  return { error: BRAND_PROBLEM_MESSAGES[result.problem], problem: result.problem };
}
