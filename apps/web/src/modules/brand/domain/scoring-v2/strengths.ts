// The strengths and interests test's scoring (#618): strength scores with top, lesser and family views, and the six
// interest types with the three-letter code, differentiation and consistency on the hexagon. Pure. Career matching is
// in `careers.ts`.
//
// Every score uses the shared rule: reverse items count `min + max − v`, a dimension is the mean of its answered items
// on 0–100. No norms: every reading is within the person (their own ranks and profile shape), and ties go to list order.
import {
  type Answers,
  type Level,
  type PlainItem,
  type Scale,
  THREE_QUARTERS,
  answeredCount,
  itemsAt,
  levelOf,
  tally,
} from './likert';
import { type Evidence, EPSILON, atLeast, cite, mean, orderByScore, toHundred } from './math';

/** The strengths inventory as its scorer needs it. Items' `dimension` is their strength. */
export interface StrengthsKey {
  readonly scale: Scale;
  /** The strengths with their family, in the instrument's order (the order that breaks ties). */
  readonly strengths: readonly { readonly key: string; readonly family: string }[];
  /** The families, in order. */
  readonly families: readonly string[];
  readonly items: readonly PlainItem[];
}

/** How many top strengths each level lists; advanced also lists this many lesser ones. */
export const STRENGTH_COUNT: Readonly<Record<Level, number>> = { basic: 3, advanced: 5 };
/** A strength outside the top three at or above this runs hot too (advanced overuse notes). */
export const RUNS_HOT_AT = 87.5;

/** One strength's score on 0–100 and its place among the person's strengths (1 for the highest; ties in list order). */
export interface StrengthScore {
  readonly key: string;
  readonly family: string;
  readonly score: number;
  readonly place: number;
}

/** The strengths, scored. */
export interface StrengthsResult {
  readonly status: 'scored';
  readonly level: Level;
  readonly answered: number;
  readonly total: number;
  /** In the instrument's order. */
  readonly scores: readonly StrengthScore[];
  /** Every strength from first place to last. */
  readonly ranking: readonly string[];
  /** The top 3 (basic) or 5 (advanced). */
  readonly top: readonly string[];
  /** Advanced: the bottom five, lowest first; basic: none. */
  readonly lesser: readonly string[];
  /** Equal scores that a top or lesser cut splits: list order decided who is in, and the chart shows the tie. */
  readonly ties: readonly (readonly string[])[];
  /** Each family's mean strength score. */
  readonly families: readonly { readonly key: string; readonly score: number | null }[];
  /** The highest family, ties in family order. */
  readonly topFamily: string | null;
  /** Advanced: the top three, and any other strength at 87.5 or more ("when a strength runs too hot"). */
  readonly runsHot: readonly string[];
  readonly basedOn: readonly Evidence[];
}

/** Not scorable: a strength without three quarters of its items answered (matching needs every strength's rank). */
export interface ScoreIncomplete {
  readonly status: 'incomplete';
  readonly level: Level;
  readonly answered: number;
  readonly total: number;
  /** The dimensions short of answers. */
  readonly missing: readonly string[];
}

/** Each dimension's 0–100 score, or the incomplete outcome. */
function scoreDimensions(
  keys: readonly string[],
  items: readonly PlainItem[],
  answers: Answers,
  scale: Scale,
  allowed: Level,
): { level: Level; answered: number; total: number; scores: Map<string, number>; missing: string[] } {
  const level = levelOf(items, answers, scale, allowed);
  const tallies = tally(keys, items, answers, scale, level, THREE_QUARTERS);
  const scores = new Map<string, number>();
  const missing: string[] = [];
  for (const entry of tallies) {
    if (entry.mean === null) missing.push(entry.key);
    else scores.set(entry.key, toHundred(entry.mean, scale.min, scale.max));
  }
  return {
    level,
    answered: answeredCount(items, answers, scale, level),
    total: itemsAt(items, level).length,
    scores,
    missing,
  };
}

/** Groups of equal scores in `ranking` that the cut after `cut` places splits. */
function splitTies(ranking: readonly string[], score: (key: string) => number, cut: number): string[] | null {
  const inside = ranking[cut - 1];
  const outside = ranking[cut];
  if (inside === undefined || outside === undefined || Math.abs(score(inside) - score(outside)) >= EPSILON) return null;
  return ranking.filter((key) => Math.abs(score(key) - score(inside)) < EPSILON);
}

/**
 * Scores the strengths. The level is advanced when an advanced-only item is answered and `allowed` permits it. Every
 * strength needs three quarters of its items at the level (the one basic item on basic), or the result is incomplete.
 */
export function scoreStrengths(
  key: StrengthsKey,
  answers: Answers,
  allowed: Level = 'advanced',
): StrengthsResult | ScoreIncomplete {
  const keys = key.strengths.map((strength) => strength.key);
  const { level, answered, total, scores, missing } = scoreDimensions(keys, key.items, answers, key.scale, allowed);
  if (missing.length > 0) return { status: 'incomplete', level, answered, total, missing };
  const score = (k: string) => scores.get(k) ?? 0;
  const ranking = orderByScore(keys.map((k) => ({ key: k, score: score(k) })));
  const count = STRENGTH_COUNT[level];
  const top = ranking.slice(0, count);
  const lesser = level === 'advanced' ? ranking.slice(-count).reverse() : [];
  const ties = [
    splitTies(ranking, score, count),
    level === 'advanced' ? splitTies(ranking, score, ranking.length - count) : null,
  ].filter((group): group is string[] => group !== null);
  const uniqueTies = ties.filter((group, i) => ties.findIndex((other) => other.join() === group.join()) === i);
  const families = key.families.map((family) => ({
    key: family,
    score: mean(key.strengths.filter((s) => s.family === family).map((s) => score(s.key))),
  }));
  const topFamily =
    orderByScore(families.flatMap((f) => (f.score === null ? [] : [{ key: f.key, score: f.score }])))[0] ?? null;
  const runsHot =
    level === 'advanced'
      ? [...ranking.slice(0, 3), ...ranking.slice(3).filter((k) => atLeast(score(k), RUNS_HOT_AT))]
      : [];
  return {
    status: 'scored',
    level,
    answered,
    total,
    scores: key.strengths.map((s) => ({
      key: s.key,
      family: s.family,
      score: score(s.key),
      place: ranking.indexOf(s.key) + 1,
    })),
    ranking,
    top,
    lesser,
    ties: uniqueTies,
    families,
    topFamily,
    runsHot,
    basedOn: [...top, ...lesser].map((k) => cite('strength', k, score(k))),
  };
}

// ── Interests ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The six interest types' letters, in hexagon order: neighbours sit next to each other, opposites three apart. */
export const HEXAGON = ['R', 'I', 'A', 'S', 'E', 'C'] as const;

/** An interest type's letter. */
export type InterestLetter = (typeof HEXAGON)[number];

/** The interests inventory as its scorer needs it. Items' `dimension` is their type's key. */
export interface InterestsKey {
  readonly scale: Scale;
  /** The six types with their letter, in hexagon order. */
  readonly types: readonly { readonly key: string; readonly letter: InterestLetter }[];
  readonly items: readonly PlainItem[];
}

/** The steps between two letters the short way round the hexagon: 0, 1 (neighbours), 2 or 3 (opposites). */
export function hexagonDistance(a: string, b: string): number {
  const i = HEXAGON.indexOf(a as InterestLetter);
  const j = HEXAGON.indexOf(b as InterestLetter);
  if (i === -1 || j === -1) throw new Error(`Not an interest letter: ${i === -1 ? a : b}`);
  const steps = Math.abs(i - j);
  return Math.min(steps, 6 - steps);
}

/** How clearly the profile leans: broad below 15 points between highest and lowest, clear above 30. */
export type Differentiation = 'broad' | 'moderate' | 'clear';

/** How well the code's first two letters agree: neighbours high, two apart medium, opposites low. */
export type Consistency = 'high' | 'medium' | 'low';

/** The interests, scored. */
export interface InterestsResult {
  readonly status: 'scored';
  readonly level: Level;
  readonly answered: number;
  readonly total: number;
  /** Each type's 0–100 score, by letter. */
  readonly scores: Readonly<Record<InterestLetter, number>>;
  /** The three highest letters, highest first, ties in hexagon order. */
  readonly code: string;
  /** Highest − lowest. */
  readonly differentiation: number;
  readonly differentiationBand: Differentiation;
  readonly consistency: Consistency;
  /** The highest type is under 35: nothing appeals much yet, so the report leans on strengths. */
  readonly lowInterest: boolean;
  readonly basedOn: readonly Evidence[];
}

/** The three-letter code of six scores by letter, ties in hexagon order. */
export function interestCode(scores: Readonly<Record<string, number>>): string {
  return orderByScore(HEXAGON.map((letter) => ({ key: letter, score: scores[letter] ?? 0 })))
    .slice(0, 3)
    .join('');
}

/** Scores the interests: each type needs three quarters of its items at the level, or the result is incomplete. */
export function scoreInterests(
  key: InterestsKey,
  answers: Answers,
  allowed: Level = 'advanced',
): InterestsResult | ScoreIncomplete {
  const { level, answered, total, scores, missing } = scoreDimensions(
    key.types.map((type) => type.key),
    key.items,
    answers,
    key.scale,
    allowed,
  );
  if (missing.length > 0) return { status: 'incomplete', level, answered, total, missing };
  const byLetter = Object.fromEntries(HEXAGON.map((letter) => [letter, 0])) as Record<InterestLetter, number>;
  for (const type of key.types) byLetter[type.letter] = scores.get(type.key) ?? 0;
  const code = interestCode(byLetter);
  const values = Object.values(byLetter);
  const differentiation = Math.max(...values) - Math.min(...values);
  const distance = hexagonDistance(code.charAt(0), code.charAt(1));
  return {
    status: 'scored',
    level,
    answered,
    total,
    scores: byLetter,
    code,
    differentiation,
    differentiationBand:
      differentiation < 15 - EPSILON ? 'broad' : differentiation > 30 + EPSILON ? 'clear' : 'moderate',
    consistency: distance <= 1 ? 'high' : distance === 2 ? 'medium' : 'low',
    lowInterest: Math.max(...values) < 35 - EPSILON,
    basedOn: HEXAGON.map((letter) => cite('interest', letter, byLetter[letter])),
  };
}
