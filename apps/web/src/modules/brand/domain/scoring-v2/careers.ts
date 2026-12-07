// Career matching (#618): the algorithm only. Xomoni's career map is private and passed in. A profile becomes a list
// of directions to explore, never a decision, a ranking of the person or a hiring signal: fit numbers stay on the
// server for calibration, and a person sees bands and reasons. Pure.
//
// Interests decide the direction (a career under the interest gate is never shown); strengths, values and work style
// only re-order inside it. Every comparison is within the person: their own ranks and profile shape, never norms.
import type { Level } from './likert';
import { type KeyedScore, atLeast, averageRanks, mean, orderByScore, pearson, tidy } from './math';
import { HEXAGON, hexagonDistance, interestCode } from './strengths';

/** One career of the map. */
export interface Career {
  readonly key: string;
  /** Three distinct interest letters, such as `ICR`. */
  readonly code: string;
  /** The three strengths it calls on most. */
  readonly strengths: readonly string[];
  /** The two values it tends to serve. */
  readonly values: readonly string[];
  /** Its level: entry, mid, senior or founder. */
  readonly level: string;
  readonly workStyles: readonly string[];
  readonly cluster: string;
}

/** A work-style tag and the personality domains it leans on: +1 when a high score suits it, −1 when a low one. */
export interface WorkStyle {
  readonly key: string;
  readonly bigFive: Readonly<Record<string, 1 | -1>>;
}

/** What matching reads about the person. Values and the personality domains are optional. */
export interface MatchProfile {
  /** Interest scores 0–100 by letter, R I A S E C. */
  readonly interests: Readonly<Record<string, number>>;
  /** Every strength's 0–100 score, in the instrument's order. */
  readonly strengths: readonly KeyedScore[];
  /** The values' scores (centred or not: only their ranks count), in circle order. */
  readonly values?: readonly KeyedScore[];
  /** Personality domain scores 0–100 by key. */
  readonly bigFive?: Readonly<Record<string, number>>;
  /** The person's career stage, a career level: a tie-break only. */
  readonly careerStage?: string;
}

/** How to match: the level (basic lists 5, advanced 10–20) and an optional level filter chosen by the person. */
export interface MatchOptions {
  readonly level: Level;
  readonly levelFilter?: string;
}

/** A career with this interest fit or more passes the gate. */
export const INTEREST_GATE = 0.55;
/** The weights of the four parts; a missing part's weight is dropped and the rest renormalised. */
export const WEIGHTS = { interest: 0.5, strength: 0.25, values: 0.15, workStyle: 0.1 } as const;
/** Advanced lists every career with this fit or more, between `ADVANCED_MIN` and `ADVANCED_MAX` careers. */
export const LIST_AT = 0.6;
/** See `LIST_AT`. */
export const ADVANCED_MIN = 10;
/** See `LIST_AT`. */
export const ADVANCED_MAX = 20;
/** Basic lists this many. */
export const BASIC_COUNT = 5;
/** At most this many careers from one cluster, by level. */
export const CLUSTER_CAP: Readonly<Record<Level, number>> = { basic: 2, advanced: 5 };
/** At most this share of the list sharing one first letter. */
export const FIRST_LETTER_SHARE = 0.6;
/** A broad profile (differentiation under this) shows at least three first letters. */
export const BROAD_UNDER = 15;

const POSITION_WEIGHTS = [3, 2, 1] as const;
const PROXIMITY = [1, 0.6, 0.25, 0] as const;
const ORDER_CREDIT = [1, 0.85, 0.7] as const;

/** Proximity by hexagon distance: 1, 0.6, 0.25, 0. */
function proximity(a: string, b: string): number {
  return PROXIMITY[hexagonDistance(a, b)] ?? 0;
}

/** A band, never a percentage: no norms, and false precision invites over-reading. */
export type FitBand = 'strong' | 'good' | 'worth-exploring';

/** The interest fit's parts. */
export interface InterestFit {
  /** Pearson's r of the person's six scores with the career code's smooth profile; `null` for a flat profile. */
  readonly r: number | null;
  /** Position-by-position agreement of the two codes, with credit for neighbours and other positions. */
  readonly congruence: number;
  /** `0.6 × (r + 1) / 2 + 0.4 × congruence`, or the congruence alone when r is undefined. */
  readonly fit: number;
}

/**
 * The hexagon-aware interest fit of a person's six scores and a career code. The code becomes a six-number profile
 * that also lights up neighbouring types (`Σ w · prox(dist)`), so the correlation compares shape: someone who rates
 * everything low but I and A highest still fits an `IAx` career.
 */
export function interestFit(interests: Readonly<Record<string, number>>, careerCode: string): InterestFit {
  const career = careerCode.split('');
  const person = interestCode(interests).split('');
  const careerVector = HEXAGON.map((type) =>
    career.reduce((sum, letter, j) => sum + (POSITION_WEIGHTS[j] ?? 0) * proximity(letter, type), 0),
  );
  const r = pearson(
    HEXAGON.map((type) => interests[type] ?? 0),
    careerVector,
  );
  let credit = 0;
  person.forEach((letter, k) => {
    const best = Math.max(...career.map((other, j) => proximity(letter, other) * (ORDER_CREDIT[Math.abs(k - j)] ?? 0)));
    credit += (POSITION_WEIGHTS[k] ?? 0) * best;
  });
  const congruence = tidy(credit / 6);
  return { r, congruence, fit: tidy(r === null ? congruence : 0.6 * ((r + 1) / 2) + 0.4 * congruence) };
}

/** `(n − 1 − rank) / (n − 1)` averaged over `keys`, ranks from the top with ties sharing their mean rank. */
function rankFit(keys: readonly string[], scores: readonly KeyedScore[]): number | null {
  if (scores.length < 2) return null;
  const ranks = averageRanks(scores);
  const fits = keys.flatMap((key) => {
    const rank = ranks.get(key);
    return rank === undefined ? [] : [(scores.length - 1 - rank) / (scores.length - 1)];
  });
  return mean(fits);
}

/** The work-style hint: each named domain's fit (`score / 100`, or `1 − score / 100` for −1), averaged. */
function workStyleFit(
  career: Career,
  styles: ReadonlyMap<string, WorkStyle>,
  bigFive: Readonly<Record<string, number>>,
) {
  const fits: number[] = [];
  for (const tag of career.workStyles) {
    for (const [domain, direction] of Object.entries(styles.get(tag)?.bigFive ?? {})) {
      const score = bigFive[domain];
      if (score === undefined) continue;
      fits.push(direction === 1 ? score / 100 : 1 - score / 100);
    }
  }
  return mean(fits);
}

/** The interest clause of "why it matched": letters shared with the person's code, or a neighbour on the hexagon. */
export type InterestReason =
  | { readonly kind: 'shared'; readonly letters: readonly string[]; readonly leadMatches: boolean }
  | { readonly kind: 'neighbour'; readonly careerLetter: string; readonly personLetter: string };

/** "Why it matched", from data the person can check in their own report. */
export interface MatchReasons {
  readonly interest: InterestReason | null;
  /** The career's strengths among the person's top five, or else among their top eight. */
  readonly strengths: { readonly kind: 'top-five' | 'stronger'; readonly strengths: readonly string[] } | null;
  /** The career's values among the person's top three. */
  readonly values: readonly string[];
  /** The career's strengths among the person's bottom five: always shown, the most useful honest signal. */
  readonly stretch: readonly string[];
}

/** One listed career. */
export interface CareerMatch {
  readonly career: string;
  readonly band: FitBand;
  /** The fit's parts, kept on the server for debugging and calibration; never shown as numbers. */
  readonly fit: {
    readonly interest: InterestFit;
    readonly strength: number | null;
    readonly values: number | null;
    readonly workStyle: number | null;
    readonly total: number;
  };
  readonly reasons: MatchReasons;
}

/** The matching result. */
export interface CareerMatches {
  readonly matches: readonly CareerMatch[];
  /** The person's interest code, with which the reasons were built. */
  readonly code: string;
  /** Differentiation under 15: the list is wider on purpose, with at least three first letters. */
  readonly broad: boolean;
  /** The six scores are all equal: the interest fit is the congruence alone. */
  readonly flatInterests: boolean;
  /** How many careers passed the gate (and the level filter). */
  readonly passedGate: number;
  /** Which optional parts were used. */
  readonly used: { readonly values: boolean; readonly workStyle: boolean };
}

/** The band of a fit: strong at F ≥ 0.80 and I ≥ 0.80, good at F ≥ 0.70 and I ≥ 0.65, else worth exploring. */
export function fitBand(total: number, interest: number): FitBand {
  if (atLeast(total, 0.8) && atLeast(interest, 0.8)) return 'strong';
  return atLeast(total, 0.7) && atLeast(interest, 0.65) ? 'good' : 'worth-exploring';
}

/**
 * Why a career matched this person, from their interest code, their strengths from first to last and their top three
 * values. The interest clause lists every shared letter (with whether the leads match), or else the first career
 * letter next to one of the person's on the hexagon.
 */
export function matchReasons(
  career: Career,
  code: string,
  strengthOrder: readonly string[],
  topValues: readonly string[],
): MatchReasons {
  const person = code.split('');
  const careerLetters = career.code.split('');
  const shared = person.filter((letter) => careerLetters.includes(letter));
  let interest: InterestReason | null = null;
  if (shared.length > 0) interest = { kind: 'shared', letters: shared, leadMatches: person[0] === careerLetters[0] };
  else {
    for (const personLetter of person) {
      const careerLetter = careerLetters.find((letter) => hexagonDistance(letter, personLetter) === 1);
      if (careerLetter) {
        interest = { kind: 'neighbour', careerLetter, personLetter };
        break;
      }
    }
  }
  const inTop = (n: number) => career.strengths.filter((s) => strengthOrder.slice(0, n).includes(s));
  const topFive = inTop(5);
  const topEight = inTop(8);
  const bottomFive = strengthOrder.slice(-5);
  return {
    interest,
    strengths:
      topFive.length > 0
        ? { kind: 'top-five', strengths: topFive }
        : topEight.length > 0
          ? { kind: 'stronger', strengths: topEight }
          : null,
    values: career.values.filter((value) => topValues.includes(value)),
    stretch: career.strengths.filter((s) => bottomFive.includes(s)),
  };
}

/**
 * Matches a profile against a career map. Careers under the interest gate are dropped, then the level filter; the rest
 * sort by fit, then interest fit, then a level matching the career stage, then key. The walk caps one cluster at 5
 * (basic 2) and one first letter at 60% of the list, a skipped career filling in when the list would come out short;
 * advanced takes every career with a fit of 0.60 or more, 10 to 20, basic takes 5. A broad profile gets at least three
 * first letters. Matching never reads age, gender, nationality, location, education or income: the profile has none.
 */
export function matchCareers(
  careers: readonly Career[],
  workStyles: readonly WorkStyle[],
  profile: MatchProfile,
  options: MatchOptions,
): CareerMatches {
  const code = interestCode(profile.interests);
  const interestValues = HEXAGON.map((letter) => profile.interests[letter] ?? 0);
  const differentiation = Math.max(...interestValues) - Math.min(...interestValues);
  const broad = differentiation < BROAD_UNDER;
  const styles = new Map(workStyles.map((style) => [style.key, style]));
  const strengthOrder = orderByScore(profile.strengths);
  const topValues = profile.values ? orderByScore(profile.values).slice(0, 3) : [];

  const scored = careers.flatMap((career) => {
    const interest = interestFit(profile.interests, career.code);
    if (interest.fit < INTEREST_GATE - 1e-9) return [];
    if (options.levelFilter !== undefined && career.level !== options.levelFilter) return [];
    const strength = rankFit(career.strengths, profile.strengths);
    const values = profile.values ? rankFit(career.values, profile.values) : null;
    const workStyle = profile.bigFive ? workStyleFit(career, styles, profile.bigFive) : null;
    const parts: [number, number | null][] = [
      [WEIGHTS.interest, interest.fit],
      [WEIGHTS.strength, strength],
      [WEIGHTS.values, values],
      [WEIGHTS.workStyle, workStyle],
    ];
    const present = parts.filter((part): part is [number, number] => part[1] !== null);
    const weight = present.reduce((sum, [w]) => sum + w, 0);
    const total = tidy(present.reduce((sum, [w, part]) => sum + w * part, 0) / weight);
    return [{ career, interest, strength, values, workStyle, total }];
  });
  const stage = (c: Career) => (profile.careerStage !== undefined && c.level === profile.careerStage ? 0 : 1);
  scored.sort(
    (a, b) =>
      b.total - a.total ||
      b.interest.fit - a.interest.fit ||
      stage(a.career) - stage(b.career) ||
      (a.career.key < b.career.key ? -1 : a.career.key > b.career.key ? 1 : 0),
  );

  const wanted =
    options.level === 'basic'
      ? BASIC_COUNT
      : Math.min(ADVANCED_MAX, Math.max(ADVANCED_MIN, scored.filter((c) => atLeast(c.total, LIST_AT)).length));
  const size = Math.min(wanted, scored.length);
  const letterCap = Math.max(1, Math.floor(FIRST_LETTER_SHARE * size));
  const picked: typeof scored = [];
  const skipped: typeof scored = [];
  for (const candidate of scored) {
    if (picked.length >= size) break;
    const sameCluster = picked.filter((c) => c.career.cluster === candidate.career.cluster).length;
    const sameLetter = picked.filter((c) => c.career.code.charAt(0) === candidate.career.code.charAt(0)).length;
    if (sameCluster >= CLUSTER_CAP[options.level] || sameLetter >= letterCap) skipped.push(candidate);
    else picked.push(candidate);
  }
  for (const candidate of skipped) if (picked.length < size) picked.push(candidate);

  if (broad) {
    const letters = () => new Set(picked.map((c) => c.career.code.charAt(0)));
    for (const candidate of scored) {
      if (letters().size >= 3) break;
      const letter = candidate.career.code.charAt(0);
      if (picked.includes(candidate) || letters().has(letter)) continue;
      // Replace the lowest-placed career whose first letter appears more than once.
      const counts = (l: string) => picked.filter((c) => c.career.code.charAt(0) === l).length;
      const index = picked.findLastIndex((c) => counts(c.career.code.charAt(0)) > 1);
      if (index === -1) break;
      picked.splice(index, 1, candidate);
    }
  }
  picked.sort((a, b) => scored.indexOf(a) - scored.indexOf(b));

  return {
    matches: picked.map((c) => ({
      career: c.career.key,
      band: fitBand(c.total, c.interest.fit),
      fit: { interest: c.interest, strength: c.strength, values: c.values, workStyle: c.workStyle, total: c.total },
      reasons: matchReasons(c.career, code, strengthOrder, topValues),
    })),
    code,
    broad,
    flatInterests: differentiation < 1e-9,
    passedGate: scored.length,
    used: { values: profile.values !== undefined, workStyle: profile.bigFive !== undefined },
  };
}
