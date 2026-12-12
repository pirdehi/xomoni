// The analyses' use cases (#542): the page with the three analyses and every earlier one, one analysis read-only, and
// making one: the archetype, personality or professional analysis, each its own call to the brand AI, from the person's
// latest takes and their latest finished interview. Each is kept with what it was built from, so a failure in one
// never loses another, and an update after a retake adds a new one and keeps the old. Making one is idempotent: an
// analysis already there (or, for an update, already built from the same takes and interview) is returned without a
// call, so a reload, a double click or a second tab costs nothing. While the five tests are on (#635), the analyses
// are built from the five's finished levels too (their readings, `results-ai-v2.ts`), and the four first tests' takes
// for the people who took them; the page lists every result besides: each test's, and the brand book's analyses.
import { promptInput, sessionsOf } from '../domain/ai-input';
import {
  type AnalysisBasis,
  type AnalysisCard,
  type AnalysisKind,
  type AnalysisRecord,
  type AnalysisSummary,
  analysisCards,
  inputsOf,
  isAnalysisKind,
  parseAnalysisContent,
  sameBasis,
} from '../domain/analyses';
import { isSessionId } from '../domain/answer-write';
import { type FinishedLevelV2, type TestResultLink, testResultLinks } from '../domain/results-list';
import { type Interview, latestFinished } from '../domain/interview';
import { testsV2Input } from '../domain/results-ai-v2';
import { aiProblemOf } from '../domain/problems';
import { type BrandProfile, hasCurrentConsent } from '../domain/start';
import { type Journey, professionalAnswers, readJourney, testsDone, testsTakenAt } from './journey';
import type { BrandAi, BrandStore, OneAtATime, RateLimiter } from './ports';
import type { TestsV2Store } from './tests-v2';
import { type BrandResult, guard, ok, refused } from './use-cases';

/** What making an analysis needs: the store and the brand AI as the person, their rate limit, one at a time, a clock. */
export interface AnalysisDeps {
  readonly store: BrandStore;
  readonly ai: BrandAi;
  /** The person's limit on brand AI requests. */
  readonly allow: RateLimiter;
  readonly once: OneAtATime;
  /** Now, for a new analysis's time on the page until it reloads. */
  readonly now: () => Date;
  /** The five tests' finished takes (#621), given only while they are on (#635): what the analyses read beside. */
  readonly results?: Pick<TestsV2Store, 'resultInput'>;
}

/** What the analyses' page shows. */
export interface AnalysesPage {
  readonly profile: BrandProfile | null;
  /** Whether the tests are done: the five while they are on (#635), or the four first tests. */
  readonly testsDone: boolean;
  /** Whether the person finished an interview, so the analyses can be made. */
  readonly interviewDone: boolean;
  /** One card per analysis, in order. */
  readonly cards: readonly AnalysisCard[];
  /** Whether a test was retaken since the latest interview began, so retaking the interview first would help. */
  readonly interviewOutdated: boolean;
  /**
   * Every test result the person has, while the five tests are on (#635): each of the five's latest finished level,
   * then each of the four first tests they finished; null while the five are off, when the page shows the analyses.
   */
  readonly results: readonly TestResultLink[] | null;
}

/** What the analyses are built from now: the latest takes and the latest finished interview, when both are there. */
function currentBasis(journey: Journey): { basis: AnalysisBasis; interview: Interview } | null {
  const interview = latestFinished(journey.interviews, journey.finished);
  if (!interview || !testsDone(journey)) return null;
  const testsV2 = Object.fromEntries(
    journey.testsV2.map(({ input, result }) => [result.test, { session: input.sessionId, level: input.level }]),
  );
  return { basis: { sessions: sessionsOf(journey.takes), testsV2, interview: interview.id }, interview };
}

/** The five tests' finished levels in the journey, as the results list reads them. */
function finishedLevels(journey: Journey): FinishedLevelV2[] {
  return journey.testsV2.map(({ input, result }) => ({
    test: result.test,
    level: input.level,
    completedAt: input.completedAt,
  }));
}

/**
 * The analyses' page: every analysis by kind, whether each is out of date, and whether the interview is done; with
 * `results` (the five tests' store, only while they are on, #635), every test result the person has too.
 */
export async function loadAnalyses(
  store: BrandStore,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BrandResult<AnalysesPage>> {
  return guard(async () => {
    const [journey, summaries] = await Promise.all([readJourney(store, results), store.analyses()]);
    const current = currentBasis(journey);
    const interview = latestFinished(journey.interviews, journey.finished);
    const began = interview ? Date.parse(interview.startedAt) : Number.NaN;
    return ok({
      profile: journey.profile,
      testsDone: testsDone(journey),
      interviewDone: interview !== null,
      cards: analysisCards(summaries, current?.basis ?? null),
      interviewOutdated: testsTakenAt(journey).some((at) => at !== null && Date.parse(at) > began),
      results: results ? testResultLinks(finishedLevels(journey), journey.takes) : null,
    });
  });
}

/** One of the person's analyses (`analysisId`, untrusted), whole; null when there is no such analysis of theirs. */
export async function loadAnalysis(store: BrandStore, analysisId: string): Promise<BrandResult<AnalysisRecord | null>> {
  if (!isSessionId(analysisId)) return ok<AnalysisRecord | null>(null);
  return guard(async () => ok(await store.analysis(analysisId)));
}

/**
 * Whether an analysis is made: `first` makes one only when the person has none of its kind (the page's first visit,
 * a retry after a failure); `update` makes a new one when the latest wasn't built from the latest takes and interview
 * (*Update my analyses*, after a retake), keeping the old one.
 */
export type AnalysisMode = 'first' | 'update';

/**
 * Makes the person's analysis of `kind` (untrusted) with the brand AI, if `mode` calls for one, and keeps it with what
 * it was built from (`brand_save_analysis`, which moves the person to `analysed` once all three exist). Needs the
 * consent, the four tests and a finished interview. An analysis that is already there is returned, with no call.
 */
export async function makeAnalysis(
  deps: AnalysisDeps,
  userId: string,
  kind: unknown,
  mode: AnalysisMode,
): Promise<BrandResult<AnalysisSummary>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  if (!isAnalysisKind(kind)) return refused('bad_input');
  return guard(async () => {
    const run = await deps.once(`${userId}:analysis:${kind}`, () => make(deps, kind, mode));
    return run.busy ? refused('busy') : run.value;
  });
}

/** {@link makeAnalysis}'s work, one at a time per person and kind. */
async function make(deps: AnalysisDeps, kind: AnalysisKind, mode: AnalysisMode): Promise<BrandResult<AnalysisSummary>> {
  const [journey, summaries] = await Promise.all([readJourney(deps.store, deps.results), deps.store.analyses()]);
  const { profile, takes } = journey;
  if (!hasCurrentConsent(profile) || profile === null) return refused('consent_required');
  if (!testsDone(journey)) return refused('tests_needed');
  const current = currentBasis(journey);
  if (!current) return refused('interview_needed');

  const latest = analysisCards(summaries, current.basis).find((card) => card.kind === kind)?.latest ?? null;
  if (latest && (mode === 'first' || (latest.basis !== null && sameBasis(latest.basis, current.basis))))
    return ok(latest);

  const testsV2 = testsV2Input(journey.testsV2);
  const input = promptInput({
    profile,
    takes,
    professional: await professionalAnswers(deps.store, takes),
    interview: current.interview,
    ...(testsV2 ? { testsV2 } : {}),
  });
  const outcome = await deps.ai.analysis(kind, input);
  if (!outcome.ok) return refused(aiProblemOf(outcome.failure), { detail: `analysis ${kind}: ${outcome.failure}` });
  const content = parseAnalysisContent(outcome.value, kind);
  if (!content) return refused('ai_retry', { detail: `analysis ${kind}: content that cannot be stored` });

  const id = await deps.store.saveAnalysis({
    kind,
    inputs: inputsOf(current.basis),
    content,
    model: outcome.model,
    promptVersion: outcome.promptVersion,
  });
  return ok({ id, kind, title: content.title, createdAt: deps.now().toISOString(), basis: current.basis });
}
