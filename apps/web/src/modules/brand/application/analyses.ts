// The analyses' use cases (#542): the page with the three analyses and every earlier one, one analysis read-only, and
// making one: the archetype, personality or professional analysis, each its own call to the brand AI, from the person's
// latest takes and their latest finished interview. Each is kept with what it was built from, so a failure in one
// never loses another, and an update after a retake adds a new one and keeps the old. Making one is idempotent: an
// analysis already there (or, for an update, already built from the same takes and interview) is returned without a
// call, so a reload, a double click or a second tab costs nothing.
import { promptInput, sessionsOf, takenAt } from '../domain/ai-input';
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
import { type Interview, latestFinished } from '../domain/interview';
import { aiProblemOf } from '../domain/problems';
import { type BrandProfile, hasCurrentConsent } from '../domain/start';
import { type Journey, readJourney, testsDone } from './journey';
import type { BrandAi, BrandStore, OneAtATime, RateLimiter } from './ports';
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
}

/** What the analyses' page shows. */
export interface AnalysesPage {
  readonly profile: BrandProfile | null;
  /** Whether the four tests are done. */
  readonly testsDone: boolean;
  /** Whether the person finished an interview, so the analyses can be made. */
  readonly interviewDone: boolean;
  /** One card per analysis, in order. */
  readonly cards: readonly AnalysisCard[];
  /** Whether a test was retaken since the latest interview began, so retaking the interview first would help. */
  readonly interviewOutdated: boolean;
}

/** What the analyses are built from now: the latest takes and the latest finished interview, when both are there. */
function currentBasis(journey: Journey): { basis: AnalysisBasis; interview: Interview } | null {
  const interview = latestFinished(journey.interviews, journey.finished);
  if (!interview || !testsDone(journey.profile, journey.takes)) return null;
  return { basis: { sessions: sessionsOf(journey.takes), interview: interview.id }, interview };
}

/** The analyses' page: every analysis by kind, whether each is out of date, and whether the interview is done. */
export async function loadAnalyses(store: BrandStore): Promise<BrandResult<AnalysesPage>> {
  return guard(async () => {
    const [journey, summaries] = await Promise.all([readJourney(store), store.analyses()]);
    const current = currentBasis(journey);
    const interview = latestFinished(journey.interviews, journey.finished);
    const began = interview ? Date.parse(interview.startedAt) : Number.NaN;
    return ok({
      profile: journey.profile,
      testsDone: testsDone(journey.profile, journey.takes),
      interviewDone: interview !== null,
      cards: analysisCards(summaries, current?.basis ?? null),
      interviewOutdated: takenAt(journey.takes).some((at) => at !== null && Date.parse(at) > began),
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
  const [journey, summaries] = await Promise.all([readJourney(deps.store), deps.store.analyses()]);
  const { profile, takes } = journey;
  if (!hasCurrentConsent(profile) || profile === null) return refused('consent_required');
  if (!testsDone(profile, takes)) return refused('tests_needed');
  const current = currentBasis(journey);
  if (!current) return refused('interview_needed');

  const latest = analysisCards(summaries, current.basis).find((card) => card.kind === kind)?.latest ?? null;
  if (latest && (mode === 'first' || (latest.basis !== null && sameBasis(latest.basis, current.basis))))
    return ok(latest);

  const questionnaire = await deps.store.session(takes.professional.id);
  const input = promptInput({
    profile,
    takes,
    professional: questionnaire?.answers ?? {},
    interview: current.interview,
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
