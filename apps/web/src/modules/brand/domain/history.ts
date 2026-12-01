// A person's tests over time (#541): each test's state (not started, in progress, done), every take of it kept, and how
// a result changed from the take before. A retake is a new session, so the history is the sessions themselves. Scores
// are shown as whole numbers, and every change is told from the numbers shown. Pure.
import type { Progress, LikertScores, TestScores } from './scoring';
import type { PublicLikert } from './instrument';
import { type ActiveInstrument, type SessionStatus, isLikertScores } from './session';

/** One take of a test, as the overview lists it. */
export interface TestRecord {
  readonly id: string;
  /** The test's key (`archetypes`, `big-five`, `values`, `professional`). */
  readonly key: string;
  /** The version of the test taken. */
  readonly version: number;
  readonly status: SessionStatus;
  readonly startedAt: string;
  readonly completedAt: string | null;
  /** The scores, once finished; null while in progress. */
  readonly scores: TestScores | null;
  /** How far it is, while in progress; null once finished. */
  readonly progress: Progress | null;
}

/** Where a person is with one test. */
export type TestState = 'not_started' | 'in_progress' | 'completed';

/** One test on the overview: its state, the take in progress, the latest finished take and every finished take. */
export interface TestCard {
  readonly instrument: ActiveInstrument;
  readonly state: TestState;
  /** The take in progress (a first take, or a retake), if any. */
  readonly open: TestRecord | null;
  /** The newest finished take, if any. */
  readonly latest: TestRecord | null;
  /** Every finished take, newest first. */
  readonly history: readonly TestRecord[];
}

const newestFirst = (a: TestRecord, b: TestRecord) =>
  (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt) || b.startedAt.localeCompare(a.startedAt);

/**
 * The overview's cards, one per active test in the order they are taken, from every take of every test. A take in
 * progress makes the test `in_progress` even when an earlier take is finished (a retake); a test with only finished
 * takes is `completed`.
 */
export function testCards(instruments: readonly ActiveInstrument[], records: readonly TestRecord[]): TestCard[] {
  return instruments.map((instrument) => {
    const mine = records.filter((record) => record.key === instrument.key);
    const history = mine.filter((record) => record.status === 'completed').sort(newestFirst);
    const open = mine.filter((record) => record.status === 'in_progress').sort(newestFirst)[0] ?? null;
    const latest = history[0] ?? null;
    const state: TestState = open ? 'in_progress' : latest ? 'completed' : 'not_started';
    return { instrument, state, open, latest, history };
  });
}

/** Whether every test has been finished at least once. False when there are no tests at all. */
export function allTestsDone(cards: readonly TestCard[]): boolean {
  return cards.length > 0 && cards.every((card) => card.latest !== null);
}

/** Whether the person has begun any test yet. */
export function anyTestBegun(cards: readonly TestCard[]): boolean {
  return cards.some((card) => card.state !== 'not_started');
}

/** The finished take of the same test just before `session`, or null for a first take. */
export function previousTake(
  records: readonly TestRecord[],
  session: { readonly id: string; readonly key: string; readonly completedAt: string | null },
): TestRecord | null {
  const finished = records
    .filter((record) => record.key === session.key && record.status === 'completed' && record.id !== session.id)
    .filter((record) => session.completedAt === null || (record.completedAt ?? '') < session.completedAt)
    .sort(newestFirst);
  return finished[0] ?? null;
}

/** A score as a person reads it: a whole number from 0 to 100, a half rounding up. */
export function displayScore(score: number): number {
  return Math.min(100, Math.max(0, Math.round(score)));
}

/** Where a score sits on 0–100, in plain words. */
export type ScoreBand = 'lower' | 'middle' | 'higher';

/** The words for each band. Insight, never a diagnosis (ADR-0052). */
export const SCORE_BAND_LABELS: Readonly<Record<ScoreBand, string>> = {
  lower: 'Less like you',
  middle: 'Somewhat like you',
  higher: 'Very like you',
};

/** The band of a shown score: up to 33 lower, from 67 higher, the middle between. */
export function scoreBand(shown: number): ScoreBand {
  if (shown <= 33) return 'lower';
  if (shown >= 67) return 'higher';
  return 'middle';
}

/** One dimension of a result, ready to show. */
export interface DimensionResult {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  /** The score shown, a whole number from 0 to 100. */
  readonly score: number;
  readonly band: ScoreBand;
  /** The change from the take before, in shown points; null for a first take or a dimension it didn't have. */
  readonly change: number | null;
  /** For the archetypes: the person's primary or secondary archetype. */
  readonly rank: 'primary' | 'secondary' | null;
}

/**
 * The dimensions of a Likert result, highest first (a tie keeps the instrument's order), each with its name, its shown
 * score and band, and its change from `previous` when there was a take before. Dimensions the scores don't have are
 * left out.
 */
export function dimensionResults(
  instrument: PublicLikert,
  scores: LikertScores,
  previous: TestScores | null = null,
): DimensionResult[] {
  const before = isLikertScores(previous) ? previous.dimensions : null;
  const rows = instrument.dimensions.flatMap((dimension) => {
    const raw = scores.dimensions[dimension.key];
    if (raw === undefined) return [];
    const score = displayScore(raw);
    const old = before?.[dimension.key];
    const rank: DimensionResult['rank'] =
      scores.primary === dimension.key ? 'primary' : scores.secondary === dimension.key ? 'secondary' : null;
    return [
      {
        key: dimension.key,
        name: dimension.name,
        description: dimension.description,
        score,
        band: scoreBand(score),
        change: old === undefined ? null : score - displayScore(old),
        rank,
      },
    ];
  });
  // Array.prototype.sort is stable: equal scores keep the instrument's order.
  return rows.sort((a, b) => b.score - a.score);
}

/** A change in shown points, in words: `+5`, `−3` (a true minus sign) or `No change`. */
export function changeLabel(change: number): string {
  if (change === 0) return 'No change';
  return change > 0 ? `+${String(change)}` : `−${String(-change)}`;
}

/** A day as the pages show it, `1 December 2026`, in UTC so the server and the browser draw the same text. */
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
