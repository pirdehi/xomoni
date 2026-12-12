import 'server-only';
// Tests v2's results pages (#621, ADR-0062), on the server: the access check of the five tests' pages (the switches,
// then the session, then the consent), the person's latest finished level of the test scored with the norm group they
// picked, and its report. The raters' round comes through its port, on the request's session (#637): its state, and
// once the person closed it with three answers or more, its pooled view.
import { notFound, redirect } from 'next/navigation';
import { createServerSupabase } from '@/shared/supabase/server';
import { type RaterRoundPort, type ResultsV2Page, loadResultsV2 } from '../application/results-v2';
import { scoreTestV2 } from '../application/score-v2';
import { type Level, type TestKey, isTestKey } from '../domain/instrument-v2';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { type ReportV2, buildReportV2 } from '../domain/report-v2';
import { BRAND_ROUTES, testV2ResultsPath } from '../domain/routes';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { hasCurrentConsent } from '../domain/start';
import { supabaseRaterRound } from '../infrastructure/supabase-rater-store';
import { type TestsV2Deps, type V2PageData, requireTestsV2, requireTestsV2Sample, testsV2Deps } from './tests-v2';

/** The signed-in person's raters' round, read on the request's Supabase session when the report asks for it. */
export const requestRaterRound: RaterRoundPort = {
  /** The caller's round: the database answers for whoever the session is. */
  round: async (userId, sessionId) => supabaseRaterRound(await createServerSupabase()).round(userId, sessionId),
};

/** A norm group from the address (`?group=`): one short key, or none. The test's own groups are checked later. */
export function groupParam(value: string | string[] | undefined): string | null {
  const one = Array.isArray(value) ? value[0] : value;
  return one !== undefined && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(one) ? one : null;
}

/**
 * One of the five tests' results page: the not-found page for a key that isn't one of them; before consent, the start
 * page; else the person's latest finished level of it, scored against `group` when it is one of the test's norm groups.
 */
export async function resultsV2PageData(
  key: string,
  group: string | null,
  deps: TestsV2Deps = testsV2Deps,
  raters: RaterRoundPort = requestRaterRound,
): Promise<V2PageData<ResultsV2Page>> {
  if (!isTestKey(key)) notFound();
  const { viewer, store } = await requireTestsV2(testV2ResultsPath(key), deps);
  const result = await loadResultsV2(store, raters, viewer.id, key, group);
  if (!result.ok) {
    if (result.problem === 'not_found') notFound();
    console.error('brand: results v2 could not load', result.problem, result.detail);
    return { ok: false, message: LOAD_FAILED_MESSAGE };
  }
  if (!hasCurrentConsent(result.value.profile)) redirect(BRAND_ROUTES.start);
  return { ok: true, data: result.value };
}

/** The sample's results page: one made-up test at one level, chosen in the address. */
export interface SampleResultsPage {
  readonly key: TestKey;
  readonly level: Level;
  readonly report: ReportV2;
  readonly sources: ResultsV2Page['sources'];
}

/**
 * The synthetic sample's results (#621), saving and reading nothing: the test `test` (personality unless it is one
 * of the five) at `level` (basic unless advanced), behind the sample's own check.
 */
export async function sampleResultsPageData(
  test: string | undefined,
  level: string | undefined,
  deps: TestsV2Deps = testsV2Deps,
): Promise<SampleResultsPage> {
  await requireTestsV2Sample(deps);
  const key: TestKey = isTestKey(test) ? test : 'personality';
  const at: Level = level === 'advanced' ? 'advanced' : 'basic';
  const input = sampleResultInputV2(key, at);
  const { references, attribution } = input.instrument;
  return {
    key,
    level: at,
    report: buildReportV2(input.instrument, scoreTestV2(input)),
    sources: { references, ...(attribution ? { attribution } : {}) },
  };
}
