// Tests v2's results use cases (#621, ADR-0062): one test's results page (the person's latest finished level, scored
// with the norm group they chose and, for perception, their raters' round only once it is closed), and every finished
// test's result for the brand AI's input (the brand book's sections and the coach). Each reads the take and its full
// definition through the store as the person, scores it with the adapter, and builds the report; nothing is written.
import { type TestKey, TEST_KEYS, isTestKey } from '../domain/instrument-v2';
import type { RaterRound } from '../domain/raters-release';
import { type ReportV2, buildReportV2 } from '../domain/report-v2';
import type { NormUse, ResultInputV2, ResultSources, TestResultV2 } from '../domain/results-v2';
import type { BrandProfile } from '../domain/start';
import { scoreTestV2 } from './score-v2';
import { type TestsV2Result, type TestsV2Store, TestsV2Error } from './tests-v2';

/**
 * The raters' round of the brand perception test (#619's tables, #637): its state, its count and, once the person
 * closed it with three answers or more, its pooled view (`brand_rater_results`).
 */
export interface RaterRoundPort {
  /** The round of `userId`, whose take `sessionId` is being reported. */
  round(userId: string, sessionId: string): Promise<RaterRound>;
}

/** One test's results page: the test, the take's report, its sources, and the norm groups to compare with. */
export interface ResultsV2Page {
  readonly profile: BrandProfile | null;
  readonly key: TestKey;
  /** The test's title, from the version taken. */
  readonly title: string;
  /** `null` while no level of the test is finished. */
  readonly result: TestResultV2 | null;
  readonly report: ReportV2 | null;
  readonly sources: ResultSources;
  /** The comparison groups a person may pick (personality), and the one picked; none for a test without norms. */
  readonly norms: NormUse | null;
}

const ok = <T>(value: T): TestsV2Result<T> => ({ ok: true, value });

/** The sources of the version taken. */
function sourcesOf(input: ResultInputV2): ResultSources {
  const { references, attribution } = input.instrument;
  return {
    references: references.map((r) => ({ cite: r.cite, url: r.url })),
    ...(attribution ? { attribution: { text: attribution.text, urls: [...attribution.urls] } } : {}),
  };
}

/** A store's failure as the problem to show; anything unexpected is `failed`. */
async function guard<T>(work: () => Promise<TestsV2Result<T>>): Promise<TestsV2Result<T>> {
  try {
    return await work();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, problem: error instanceof TestsV2Error ? error.problem : 'failed', detail };
  }
}

/**
 * The results page of the test `key` (untrusted) for the signed-in person: their latest take with a finished level,
 * scored at that level against the norm group `group` when it is one of the test's (else everyone), with their
 * raters' round for perception, and its report. A key that isn't one of the five is `not_found`; a test with no
 * finished level has no result, and the page says to finish it.
 */
export async function loadResultsV2(
  store: TestsV2Store,
  raters: RaterRoundPort,
  userId: string,
  key: unknown,
  group: string | null = null,
): Promise<TestsV2Result<ResultsV2Page>> {
  if (!isTestKey(key)) return { ok: false, problem: 'not_found' };
  return guard(async (): Promise<TestsV2Result<ResultsV2Page>> => {
    const [profile, input] = await Promise.all([store.profile(), store.resultInput(key)]);
    if (!input) {
      const test = await store.myTest(key);
      if (!test) return { ok: false, problem: 'not_found' };
      return ok({
        profile,
        key,
        title: test.instrument.title,
        result: null,
        report: null,
        sources: {
          references: test.instrument.references,
          ...(test.instrument.attribution ? { attribution: test.instrument.attribution } : {}),
        },
        norms: null,
      });
    }
    const round = key === 'brand-perception' ? await raters.round(userId, input.sessionId) : undefined;
    const result = scoreTestV2(input, { group, ...(round ? { raters: round } : {}) });
    return ok({
      profile,
      key,
      title: input.instrument.title,
      result,
      report: buildReportV2(input.instrument, result),
      sources: sourcesOf(input),
      norms: result.outcome.test === 'personality' ? result.outcome.norms : null,
    });
  });
}

/** One finished test's result with the test it was scored on: what the brand AI's input reads. */
export interface FinishedTestV2 {
  readonly input: ResultInputV2;
  readonly result: TestResultV2;
}

/**
 * Every one of the five tests the person finished a level of, scored, in the order they are taken (for the brand
 * book's sections and the coach). A test that can't be read is left out rather than failing the book: the four
 * tests' scores and the analyses still feed it. Raters are never read here: their view is the person's to see first.
 */
export async function finishedTestsV2(store: Pick<TestsV2Store, 'resultInput'>): Promise<FinishedTestV2[]> {
  const finished = await Promise.all(TEST_KEYS.map((key) => finishedTestV2(store, key)));
  return finished.flatMap((one) => (one ? [one] : []));
}

/**
 * One of the five tests, `key`, scored at the level the person finished, as {@link finishedTestsV2} reads each (#680:
 * the brand glance's archetype reads the archetype and shadow test alone): null before a level of it is finished, or
 * when it can't be read, which is logged and left out rather than failing the page.
 */
export async function finishedTestV2(
  store: Pick<TestsV2Store, 'resultInput'>,
  key: TestKey,
): Promise<FinishedTestV2 | null> {
  const input = await store.resultInput(key).catch((error: unknown) => {
    console.error('brand: a v2 result could not be read', key, error instanceof Error ? error.message : error);
    return null;
  });
  return input ? { input, result: scoreTestV2(input) } : null;
}
