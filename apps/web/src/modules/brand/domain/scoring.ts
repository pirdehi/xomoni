// The scoring engine of the brand book's tests (#539). A Likert item counts its answer `v`, or `min + max − v`
// when it is reverse-keyed; a dimension's score is the mean of its items, scaled to 0–100 and rounded to one decimal;
// the archetypes' primary is the highest dimension and the secondary the next, a tie going to the dimension listed
// first; and a test is complete only when every item is answered (a questionnaire's every required item).
//
// The database scores a finished test by the same rule (`brand_score_session`), so the scoring key never leaves it
// (ADR-0052); both are checked against the same cases with the same numbers (`scoring.test.ts`, `brand_tests.test.sql`).
// To agree to the last decimal, both work in integers: means are compared by cross-multiplying sums and counts, and a
// score is `round(1000 × (S − n·min) / (n × (max − min))) / 10`, which is exact wherever it lands on a half. Pure.
import { type AnswerProblem, type AnswerableInstrument, type Answers, answerProblem } from './answers';
import { ARCHETYPES_KEY, type Instrument, type LikertInstrument } from './instrument';

/** A Likert test's result, as `brand_test_results.scores` holds it. */
export interface LikertScores {
  /** Each dimension's score, 0 to 100 with one decimal, by dimension key. */
  readonly dimensions: Readonly<Record<string, number>>;
  /** The archetypes' highest dimension; only the archetypes have one. */
  readonly primary?: string;
  /** The archetypes' second-highest dimension, when there are two or more. */
  readonly secondary?: string;
}

/** A finished test's scores: a Likert test's, or a questionnaire's, which has none (`{}`). */
export type TestScores = LikertScores | Readonly<Record<string, never>>;

/** How far a person is through a test. */
export interface Progress {
  /** Items answered (a questionnaire's required items only). */
  readonly answered: number;
  /** Items to answer: every item of a Likert test, a questionnaire's required ones. */
  readonly total: number;
  /** Percent answered, rounded down, so it reads 100 only when the test is complete. */
  readonly completeness: number;
  /** Whether every item to answer is answered. */
  readonly complete: boolean;
}

/** A test's state from its answers: complete with its scores, incomplete with its progress, or holding a bad answer. */
export type TestOutcome =
  | { readonly status: 'complete'; readonly scores: TestScores }
  | { readonly status: 'incomplete'; readonly progress: Progress }
  | { readonly status: 'invalid'; readonly itemKey: string; readonly problem: AnswerProblem };

/** The items a person must answer to finish `instrument`. */
function itemsToAnswer(instrument: AnswerableInstrument): readonly string[] {
  return instrument.kind === 'likert'
    ? instrument.items.map((item) => item.key)
    : instrument.items.filter((item) => item.required).map((item) => item.key);
}

/**
 * How far `answers` go through `instrument`, its whole definition or what a person taking it sees. An answer to an
 * unknown item counts for nothing.
 */
export function progress(instrument: AnswerableInstrument, answers: Answers): Progress {
  const keys = itemsToAnswer(instrument);
  const answered = keys.filter((key) => Object.hasOwn(answers, key)).length;
  const total = keys.length;
  return {
    answered,
    total,
    completeness: total === 0 ? 100 : Math.floor((100 * answered) / total),
    complete: answered === total,
  };
}

/** A dimension's sum of counted answers and number of items. */
interface Tally {
  readonly key: string;
  readonly sum: number;
  readonly count: number;
}

/** Each dimension's tally, in the instrument's order. Every item must have its (valid) answer. */
function tallies(instrument: LikertInstrument, answers: Answers): Tally[] {
  const { min, max } = instrument.scale;
  return instrument.dimensions.map((dimension) => {
    let sum = 0;
    let count = 0;
    for (const item of instrument.items) {
      if (item.dimension !== dimension.key) continue;
      const value = answers[item.key] as number;
      sum += item.reverse ? min + max - value : value;
      count++;
    }
    return { key: dimension.key, sum, count };
  });
}

/** A tally's mean on 0–100 with one decimal, computed so that a half rounds up exactly as Postgres rounds it. */
function scaled(tally: Tally, min: number, max: number): number {
  return Math.round((1000 * (tally.sum - tally.count * min)) / (tally.count * (max - min))) / 10;
}

/** The dimensions from highest mean to lowest, a tie keeping the order they are listed in. */
function ranked(list: readonly Tally[]): Tally[] {
  // Array.prototype.sort is stable: equal means keep their listed order.
  return [...list].sort((a, b) => b.sum * a.count - a.sum * b.count);
}

/**
 * The dimensions of a complete Likert test from highest to lowest, a tie going to the one listed first: the order
 * of a person's archetypes, values or traits. Answers must be complete and valid (`scoreTest` says whether they are).
 */
export function rankDimensions(instrument: LikertInstrument, answers: Answers): string[] {
  return ranked(tallies(instrument, answers)).map((tally) => tally.key);
}

/** The scores of a complete Likert test whose answers are all valid. */
function likertScores(instrument: LikertInstrument, answers: Answers): LikertScores {
  const { min, max } = instrument.scale;
  const list = tallies(instrument, answers);
  const dimensions = Object.fromEntries(list.map((tally) => [tally.key, scaled(tally, min, max)]));
  if (instrument.key !== ARCHETYPES_KEY) return { dimensions };
  const [primary, secondary] = ranked(list);
  return {
    dimensions,
    ...(primary ? { primary: primary.key } : {}),
    ...(secondary ? { secondary: secondary.key } : {}),
  };
}

/**
 * Scores a test from its answers: every answer is checked against its item first, then the test must be complete.
 * A questionnaire has no scores: its result is `{}`, and its answers are what is kept.
 */
export function scoreTest(instrument: Instrument, answers: Answers): TestOutcome {
  for (const [itemKey, value] of Object.entries(answers)) {
    const problem = answerProblem(instrument, itemKey, value);
    if (problem) return { status: 'invalid', itemKey, problem };
  }
  const state = progress(instrument, answers);
  if (!state.complete) return { status: 'incomplete', progress: state };
  return { status: 'complete', scores: instrument.kind === 'likert' ? likertScores(instrument, answers) : {} };
}
