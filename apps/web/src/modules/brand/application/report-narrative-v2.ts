// The five tests' reports in the brand AI's words (#636, ADR-0070): reading the stored words of a report when they
// still fit it, and writing them when they don't. Words are written on demand, when the person opens their report, one
// call per take and level: the report is built as the results page builds it (compared with everyone, the raters'
// round as the page reads it), its facts are digested, and stored words written from the same facts are used with no
// call. Otherwise the brand AI is asked once (the gateway checks the budget first and retries once on an answer that
// fails the grounding checks), the answer is checked again here, and kept with the digest of its facts. Whatever goes
// wrong, the deterministic report is what the person reads: nothing here ever stops a report from showing.
import type { Level, TestKey } from '../domain/instrument-v2';
import { isTestKey } from '../domain/instrument-v2';
import { aiProblemOf } from '../domain/problems';
import {
  type NarrativeInput,
  type ReportFacts,
  type ReportNarrative,
  type StoredNarrative,
  checkNarrative,
  factsDigestText,
  narrativeIfCurrent,
  narrativeInput,
  reportFacts,
} from '../domain/report-narrative-v2';
import type { ReportV2 } from '../domain/report-v2';
import type { TestResultV2 } from '../domain/results-v2';
import { hasCurrentConsent } from '../domain/start';
import type { AiOutcome, OneAtATime, RateLimiter } from './ports';
import { type RaterRoundPort, loadResultsV2 } from './results-v2';
import type { TestsV2Store } from './tests-v2';
import { type BrandResult, guard, ok, refused } from './use-cases';

/** Words to keep for one take's report at one level, with the digest of the facts they were written from. */
export interface NarrativeToSave {
  readonly sessionId: string;
  readonly level: Level;
  readonly factsDigest: string;
  readonly content: ReportNarrative;
  readonly model: string;
  readonly promptVersion: number;
}

/** Where a report's words are kept (`brand_report_narratives`, as the person: their own rows only). */
export interface NarrativeStore {
  /** The words kept for the take `sessionId` at `level`, or null when there are none. */
  narrative(sessionId: string, level: Level): Promise<StoredNarrative | null>;
  /** Keeps words for a take's level, replacing any kept before (`brand_save_report_narrative`). */
  saveNarrative(narrative: NarrativeToSave): Promise<void>;
}

/** The brand AI as a report's narrative uses it: one call, through the gateway's checks and budget. */
export interface ReportAi {
  /** The narrative of `test`'s report at `level`, from its facts: the gateway's checked answer, or its failure. */
  narrative(test: TestKey, level: Level, input: NarrativeInput): Promise<AiOutcome<unknown>>;
}

/** What reading a report's words needs: their store, and the digest of a text (SHA-256, hex). */
export interface NarrativeReadDeps {
  readonly narratives: NarrativeStore;
  readonly digest: (text: string) => Promise<string>;
}

/** What writing a report's words needs, beside reading them: the results, the raters' round, the AI and the limits. */
export interface NarrativeWriteDeps extends NarrativeReadDeps {
  readonly results: TestsV2Store;
  readonly raters: RaterRoundPort;
  readonly ai: ReportAi;
  /** The person's limit on brand AI requests. */
  readonly allow: RateLimiter;
  readonly once: OneAtATime;
}

/** A report's words as its page reads them: the words when stored ones still fit, and whether to ask for them. */
export interface NarrativeView {
  /** The words, when stored ones were written from the same facts and still pass every check; else null. */
  readonly narrative: ReportNarrative | null;
  /** Whether the page asks for words when it opens: none fit, and the report has facts to write from. */
  readonly write: boolean;
}

/** Nothing to show, and nothing to ask for. */
const NOTHING: NarrativeView = { narrative: null, write: false };

/**
 * The stored words of a take's report, for its page: shown when they were written from the same facts and pass every
 * check again; otherwise the page asks for new ones. Never throws: words that can't be read leave the report as it is,
 * and the page asks again.
 */
export async function narrativeView(
  deps: NarrativeReadDeps,
  result: TestResultV2,
  report: ReportV2,
): Promise<NarrativeView> {
  const facts = reportFacts(report);
  if (facts.sections.length === 0) return NOTHING;
  try {
    const [digest, stored] = await Promise.all([
      deps.digest(factsDigestText(facts)),
      deps.narratives.narrative(result.sessionId, result.level),
    ]);
    const narrative = narrativeIfCurrent(stored, facts, digest);
    return { narrative, write: narrative === null };
  } catch (error) {
    console.error('brand: a report narrative could not be read', error instanceof Error ? error.message : error);
    return { narrative: null, write: true };
  }
}

/**
 * Writes the words of the signed-in person's report of the test `key` (untrusted), at the level they finished, unless
 * words written from the same facts are kept already, which come back with no call. Needs the brand book's consent and
 * a finished level; a report with nothing to write from comes back as null. One at a time per person and test.
 */
export async function writeNarrative(
  deps: NarrativeWriteDeps,
  userId: string,
  key: unknown,
): Promise<BrandResult<ReportNarrative | null>> {
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  if (!isTestKey(key)) return refused('bad_input');
  return guard(async () => {
    const run = await deps.once(`${userId}:narrative:${key}`, () => write(deps, userId, key));
    return run.busy ? refused('busy') : run.value;
  });
}

/** {@link writeNarrative}'s work, one at a time per person and test. */
async function write(
  deps: NarrativeWriteDeps,
  userId: string,
  key: TestKey,
): Promise<BrandResult<ReportNarrative | null>> {
  const page = await loadResultsV2(deps.results, deps.raters, userId, key, null);
  if (!page.ok)
    return refused(page.problem === 'not_found' || page.problem === 'signed_out' ? page.problem : 'failed', {
      detail: `report narrative ${key}: ${page.problem}${page.detail ? ` (${page.detail})` : ''}`,
    });
  const { profile, result, report } = page.value;
  if (!hasCurrentConsent(profile)) return refused('consent_required');
  if (!result || !report) return refused('not_found');
  const facts = reportFacts(report);
  if (facts.sections.length === 0) return ok<ReportNarrative | null>(null);
  const digest = await deps.digest(factsDigestText(facts));
  const kept = narrativeIfCurrent(await deps.narratives.narrative(result.sessionId, result.level), facts, digest);
  if (kept) return ok<ReportNarrative | null>(kept);
  return ask(deps, result, facts, digest);
}

/** Asks the brand AI for a report's words, checks them against its facts, and keeps them. */
async function ask(
  deps: NarrativeWriteDeps,
  result: TestResultV2,
  facts: ReportFacts,
  digest: string,
): Promise<BrandResult<ReportNarrative | null>> {
  const outcome = await deps.ai.narrative(result.test, result.level, narrativeInput(facts));
  if (!outcome.ok)
    return refused(aiProblemOf(outcome.failure), { detail: `report narrative ${result.test}: ${outcome.failure}` });
  const checked = checkNarrative(outcome.value, facts);
  if (!checked.ok)
    return refused('ai_retry', { detail: `report narrative ${result.test}: ${checked.problems.join('; ')}` });
  await deps.narratives.saveNarrative({
    sessionId: result.sessionId,
    level: result.level,
    factsDigest: digest,
    content: checked.value,
    model: outcome.model,
    promptVersion: outcome.promptVersion,
  });
  return ok<ReportNarrative | null>(checked.value);
}
