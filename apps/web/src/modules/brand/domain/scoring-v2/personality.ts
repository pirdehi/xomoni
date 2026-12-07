// The personality test's scoring (#618): facets and domains, the derived aspects, and the Xomoni type lens read from
// them (four letters with a balanced band and a confidence each, the dominant function, the function stack, the four
// shadow positions, "in the grip"), plus top strengths, overused strengths and blind spots. Pure.
//
// Scores are raw on the item scale (1–5): a facet is the mean of its answered items after reverse keys, a domain the
// mean of its facets. Each facet and domain has two positions: its place in the person's own profile, always, and its
// percentile against a norm table when one is given (published norms for the group the caller picks, a short-form
// table for basic). With norms, the lens's band, the overused strengths, the grip's low facets and the anchors use
// percentiles (jung-lens §8); without, raw cut-offs. The lens has no questions of its own. Which facets feed each
// letter and which anchor each function is the scoring key, so it is passed in (`TypeLensKey`), never written here.
import {
  type Answers,
  type Level,
  type PlainItem,
  type Scale,
  THREE_QUARTERS,
  answeredCount,
  levelOf,
  tally,
} from './likert';
import { type Evidence, atLeast, atMost, cite, mean, orderByScore, placesInProfile, tidy, toHundred } from './math';
import { type NormTable, percentileOf } from './norms';

/** The four letters of the type lens and the A/T suffix, each read from one index. */
export type Axis = 'EI' | 'NS' | 'FT' | 'JP' | 'AT';

/** The four letters of a code, in their order in it. */
export const CODE_AXES = ['EI', 'NS', 'FT', 'JP'] as const;

/** Each axis's high pole (index above the midpoint) and low pole. */
export const POLES: Readonly<Record<Axis, readonly [high: string, low: string]>> = {
  EI: ['E', 'I'],
  NS: ['N', 'S'],
  FT: ['F', 'T'],
  JP: ['J', 'P'],
  AT: ['A', 'T'],
};

/**
 * The lean of an index of exactly the midpoint, for computation only: I, N, F, P (and A for the suffix, which is then
 * balanced and never shown). A report shows such a letter as balanced and never names this letter as the person's.
 */
const MIDPOINT_LEAN: Readonly<Record<Axis, string>> = { EI: 'I', NS: 'N', FT: 'F', JP: 'P', AT: 'A' };

/** The eight functions: a perceiving (N, S) or judging (T, F) letter with its attitude, `e` outward or `i` inward. */
export type FunctionCode = 'Se' | 'Si' | 'Ne' | 'Ni' | 'Te' | 'Ti' | 'Fe' | 'Fi';

/** Every function code, in a fixed order. */
export const FUNCTION_CODES: readonly FunctionCode[] = ['Se', 'Si', 'Ne', 'Ni', 'Te', 'Ti', 'Fe', 'Fi'];

/** A facet in a letter's index and its weight. */
export interface WeightedFacet {
  readonly facet: string;
  readonly weight: number;
}

/** Where a letter's index comes from: one domain score, or a weighted mean of facet scores. */
export type LetterSource = { readonly domain: string } | { readonly facets: readonly WeightedFacet[] };

/** A facet that confirms a function when high; `reverse` counts it as `min + max − score`. */
export interface AnchorFacet {
  readonly facet: string;
  readonly reverse?: boolean;
}

/** The type lens's private key: each axis's source and each function's anchor facets. */
export interface TypeLensKey {
  readonly sources: Readonly<Record<Axis, LetterSource>>;
  readonly anchors: Readonly<Record<FunctionCode, readonly AnchorFacet[]>>;
}

/** A derived aspect: the mean of some facets of one domain. */
export interface AspectDefinition {
  readonly key: string;
  readonly domain: string;
  readonly facets: readonly string[];
}

/** The personality test as its scorer needs it. Items' `dimension` is their facet. */
export interface PersonalityKey {
  readonly scale: Scale;
  /** The domains, in the instrument's order. */
  readonly domains: readonly string[];
  /** The facets with their domain, in the instrument's order (the order that breaks ties). */
  readonly facets: readonly { readonly key: string; readonly domain: string }[];
  readonly items: readonly PlainItem[];
  /** The domain whose low facets shade "in the grip" (emotional stability, high = calm). */
  readonly stability: string;
  readonly lens: TypeLensKey;
  /** The advanced report's derived aspects; none when left out. */
  readonly aspects?: readonly AspectDefinition[];
}

/**
 * Norm tables for one form (basic or advanced) and one norm group, by facet, domain and, optionally, letter index.
 * A letter read from a domain uses that domain's table when it has no index table of its own; a letter with neither
 * keeps the raw rule.
 */
export interface PersonalityNorms {
  readonly facets?: Readonly<Record<string, NormTable | undefined>>;
  readonly domains?: Readonly<Record<string, NormTable | undefined>>;
  readonly indices?: Readonly<Partial<Record<Axis, NormTable>>>;
}

/** How to score: the highest level allowed (default advanced), and the norm tables for each form, when there are any. */
export interface PersonalityOptions {
  readonly allowed?: Level;
  readonly norms?: Readonly<Partial<Record<Level, PersonalityNorms>>>;
}

/** A score's band: raw, lower below 2.625, middle up to 3.375, higher above; with norms, below 30th, 30–70th, above. */
export type Band = 'lower' | 'middle' | 'higher';

/** A confidence level of one letter. */
export type LetterConfidence = 'balanced' | 'slight' | 'clear' | 'strong';

/** One facet's result. `score` is `null` ("not enough answers") below its minimum of answered items. */
export interface FacetResult {
  readonly key: string;
  readonly domain: string;
  readonly score: number | null;
  /** The same on 0–100, `(score − 1) / 4 × 100`, for pipelines that expect it. */
  readonly percent: number | null;
  readonly band: Band | null;
  /** The percentile in the norm group, when a norm table for this facet was given. */
  readonly percentile: number | null;
  /** The place among the person's own scored facets, 1 for the highest, ties sharing a place. */
  readonly place: number | null;
  readonly answered: number;
  readonly total: number;
}

/** One domain's result: the mean of its scored facets, `null` when more than one facet is missing. */
export interface DomainResult {
  readonly key: string;
  readonly score: number | null;
  readonly percent: number | null;
  readonly band: Band | null;
  readonly percentile: number | null;
  /** The place among the person's own scored domains. */
  readonly place: number | null;
  readonly facetsScored: number;
}

/** One derived aspect, `null` unless every facet it averages is scored. */
export interface AspectResult {
  readonly key: string;
  readonly domain: string;
  readonly score: number | null;
  readonly band: Band | null;
}

/** One letter of the lens. */
export interface LetterReading {
  readonly axis: Axis;
  /** The index on the item scale. */
  readonly index: number;
  /** `|index − midpoint|`. */
  readonly distance: number;
  /** The pole the index leans to; at exactly the midpoint, the fixed tie-break letter (`atMidpoint`). */
  readonly lean: string;
  readonly atMidpoint: boolean;
  /** The index's percentile when normed: then the lean and the confidence follow it, not the raw distance. */
  readonly percentile: number | null;
  readonly balanced: boolean;
  readonly confidence: LetterConfidence;
  /**
   * How far toward the leaning pole, as a picture, never "accuracy" or "certainty": raw, `50 + 25 × distance`;
   * normed, the percentile on the leaning side (`max(p, 100 − p)`). Rounded.
   */
  readonly leanPercent: number;
  /** Weight-2 facets on the other side of the midpoint by 0.50 or more (advanced only), which lowered the level. */
  readonly disagreeing: readonly string[];
  readonly basedOn: readonly Evidence[];
}

/** The four conscious positions and their four shadow positions (each a conscious one with its attitude flipped). */
export interface FunctionStack {
  readonly code: string;
  readonly dominant: FunctionCode;
  readonly auxiliary: FunctionCode;
  readonly tertiary: FunctionCode;
  readonly inferior: FunctionCode;
  readonly opposing: FunctionCode;
  readonly criticalElder: FunctionCode;
  readonly trickster: FunctionCode;
  readonly transformer: FunctionCode;
}

/** The dominant function, or the two it sits between when a letter that decides it is balanced. */
export type DominantReading =
  | { readonly shown: true; readonly function: FunctionCode; readonly anchor: number | null }
  | { readonly shown: false; readonly between: readonly [FunctionCode, FunctionCode] };

/** The full stack (advanced): one, two close patterns when one letter is balanced, or none. */
export type StackReading =
  | { readonly kind: 'one'; readonly stack: FunctionStack }
  | { readonly kind: 'two-close'; readonly balanced: Axis; readonly stacks: readonly [FunctionStack, FunctionStack] }
  | { readonly kind: 'none'; readonly balanced: readonly Axis[] };

/** A shadow position's names, in the eight-position order 5 to 8. */
export type ShadowPositionName = 'opposing' | 'critical-elder' | 'trickster' | 'transformer';

/** One shadow position, softened when its function's anchor is already high (`≥ midpoint + b`, normed `≥ 60th`). */
export interface ShadowPosition {
  readonly position: ShadowPositionName;
  readonly function: FunctionCode;
  readonly anchor: number | null;
  readonly anchorPercentile: number | null;
  readonly softened: boolean;
}

/** The four shadow positions (advanced), shown only when no letter of the code is balanced. */
export type ShadowReading =
  | { readonly shown: true; readonly positions: readonly ShadowPosition[] }
  | { readonly shown: false; readonly balanced: readonly Axis[] };

/** "In the grip" (advanced, when the dominant is shown): the inferior function, shaded by the lowest stability facets. */
export interface GripReading {
  readonly inferior: FunctionCode;
  /** Up to two stability facets at or below `midpoint − b` (normed, at or below the 30th), lowest first. */
  readonly shading: readonly { readonly facet: string; readonly score: number; readonly percentile: number | null }[];
  /** No stability facet is that low: the pattern is most likely only after long strain. */
  readonly calm: boolean;
  /** The inferior function's anchor is at or above `midpoint + b`: the grip is often milder and shorter. */
  readonly developed: boolean;
  readonly basedOn: readonly Evidence[];
}

/** The type lens as a whole. */
export interface TypeLens {
  /** The balanced band's half-width used: 0.25 advanced, 0.35 basic (F/T adds 0.10). */
  readonly band: number;
  readonly letters: Readonly<Record<Axis, LetterReading>>;
  /** The code with balanced letters as `x`, such as `INxJ`. */
  readonly code: string;
  /** A or T, or `null` when stability is balanced. */
  readonly suffix: 'A' | 'T' | null;
  /** The code from the leaning letters, used only where a rule says so (echoes "your lean"). */
  readonly leaningCode: string;
  /** The code with its least confident letter flipped (ties F/T, J/P, N/S, E/I), for "does it fit?". */
  readonly neighbourCode: string;
  /** The code's balanced letters. */
  readonly balanced: readonly Axis[];
  readonly dominant: DominantReading;
  /** Every function's anchor score, `null` when none of its anchor facets is scored. */
  readonly anchors: Readonly<Record<FunctionCode, number | null>>;
  /**
   * Every function's anchor percentile when every one of its anchor facets is normed: the mean of their percentiles,
   * a reversed facet counting `100 − p` (an approximation: the anchors have no norms of their own).
   */
  readonly anchorPercentiles: Readonly<Record<FunctionCode, number | null>>;
  /** Advanced only; `null` on basic. */
  readonly stack: StackReading | null;
  /** Advanced only; `null` on basic. */
  readonly shadow: ShadowReading | null;
  /** Advanced only, when the dominant is shown; else `null`. */
  readonly grip: GripReading | null;
}

/** A strength or blind spot: a facet with its score, and its percentile when normed. */
export interface FacetScore {
  readonly facet: string;
  readonly score: number;
  readonly percentile?: number | null;
}

/** Overused strengths (advanced): up to three facets at or above 4.40 raw, or at or above the 85th percentile normed. */
export interface OverusedStrengths {
  readonly facets: readonly FacetScore[];
  /** The dominant is shown and its anchor is at or above 4.40 too: it is also the first thing to grow under strain. */
  readonly dominantAlsoHigh: boolean;
}

/** Blind spots (advanced): up to three facets at or below 2.50, and the less practised functions when the stack is one. */
export interface BlindSpots {
  readonly facets: readonly FacetScore[];
  readonly lessPractised: readonly FunctionCode[];
}

/** The personality test's result. */
export interface PersonalityResult {
  readonly level: Level;
  /** Whether a norm table for this level was given: percentiles are then shown and the normed rules apply. */
  readonly normed: boolean;
  readonly answered: number;
  readonly total: number;
  readonly facets: readonly FacetResult[];
  readonly domains: readonly DomainResult[];
  /** Advanced only (empty on basic). */
  readonly aspects: readonly AspectResult[];
  /** `null` when an index it needs couldn't be scored. */
  readonly lens: TypeLens | null;
  /** Up to three facets of 4 or more, highest first (ties: the higher domain, then facet order). */
  readonly topStrengths: readonly FacetScore[];
  /** Advanced only; `null` on basic, where one item per facet is too thin. */
  readonly overused: OverusedStrengths | null;
  /** Advanced only; `null` on basic. */
  readonly blindSpots: BlindSpots | null;
}

/** The balanced band's half-width on each level (one item per facet on basic is less certain). */
export const BALANCED_BAND: Readonly<Record<Level, number>> = { basic: 0.35, advanced: 0.25 };
/** F/T rests on the weakest link, so its band is wider by this much. */
export const FT_EXTRA_BAND = 0.1;
/** The overused-strength line until norms: the top 15% of the 1–5 range, `1 + 0.85 × 4`. */
export const OVERUSED_AT = 4.4;
/** A strength in the basic report's top three is at least this. */
export const STRENGTH_AT = 4;
/** A blind spot is at most this (raw, normed or not: the spec gives no percentile rule for it). */
export const BLIND_SPOT_AT = 2.5;

/**
 * The normed rules (jung-lens §8), as distances from the 50th percentile: balanced within 10 (40–60; F/T within 15,
 * 35–65), slight within 20, clear within 35, strong beyond; overused at the 85th; a low stability facet at the 30th or
 * below; an anchor high at the 60th or above.
 */
export const NORMED = {
  balanced: 10,
  ftBalanced: 15,
  slight: 20,
  clear: 35,
  overused: 85,
  lowStability: 30,
  anchorHigh: 60,
} as const;

/** The band of a raw 1–5 score. */
export function bandOf(score: number): Band {
  if (score < 2.625) return 'lower';
  return score > 3.375 ? 'higher' : 'middle';
}

/** The band of a percentile: lower below the 30th, middle from the 30th to the 70th, higher above. */
export function bandOfPercentile(percentile: number): Band {
  if (percentile < 30) return 'lower';
  return percentile > 70 ? 'higher' : 'middle';
}

/** A normed letter's confidence before adjustments, from its percentile's distance from the 50th. */
function normedConfidence(percentile: number, axis: Axis): LetterConfidence {
  const away = Math.abs(percentile - 50);
  if (atMost(away, axis === 'FT' ? NORMED.ftBalanced : NORMED.balanced)) return 'balanced';
  if (atMost(away, NORMED.slight)) return 'slight';
  return atMost(away, NORMED.clear) ? 'clear' : 'strong';
}

/** A letter's confidence before adjustments, from its distance and its band. */
function rawConfidence(distance: number, band: number): LetterConfidence {
  if (distance < band - 1e-9) return 'balanced';
  if (distance < 0.6 - 1e-9) return 'slight';
  return distance < 1 - 1e-9 ? 'clear' : 'strong';
}

/** One level lower, never below slight; balanced stays balanced. */
function dropOne(confidence: LetterConfidence): LetterConfidence {
  if (confidence === 'strong') return 'clear';
  return confidence === 'clear' ? 'slight' : confidence;
}

/** The function code of a perceiving or judging letter with its attitude. */
function fn(letter: string, attitude: 'e' | 'i'): FunctionCode {
  return `${letter}${attitude}` as FunctionCode;
}

/** The other letter of the same pair (N ↔ S, T ↔ F). */
function opposite(letter: string): string {
  return { N: 'S', S: 'N', T: 'F', F: 'T' }[letter] ?? letter;
}

/** The same function with its attitude flipped. */
function flipped(code: FunctionCode): FunctionCode {
  return fn(code.charAt(0), code.charAt(1) === 'e' ? 'i' : 'e');
}

/**
 * The function stack of a four-letter code, by the type-dynamics convention: J/P names the function used in the outer
 * world (J the judging one, P the perceiving one); an E code's dominant is that one, an I code's dominant the other
 * middle letter, inward; the auxiliary is the other middle letter in the opposite attitude; the tertiary is the
 * auxiliary's opposite in the dominant's attitude; the inferior is the dominant's opposite in the opposite attitude.
 * The shadow positions are those four with their attitudes flipped. Throws on anything but a code like `INTJ`.
 */
export function functionStack(code: string): FunctionStack {
  if (!/^[EI][NS][FT][JP]$/.test(code)) throw new Error(`Not a four-letter code: ${code}`);
  const extravert = code.charAt(0) === 'E';
  const perceiving = code.charAt(1);
  const judging = code.charAt(2);
  const outward = code.charAt(3) === 'J' ? judging : perceiving;
  const inward = outward === judging ? perceiving : judging;
  const dominantLetter = extravert ? outward : inward;
  const auxiliaryLetter = extravert ? inward : outward;
  const dominantAttitude = extravert ? 'e' : 'i';
  const otherAttitude = extravert ? 'i' : 'e';
  const dominant = fn(dominantLetter, dominantAttitude);
  const auxiliary = fn(auxiliaryLetter, otherAttitude);
  const tertiary = fn(opposite(auxiliaryLetter), dominantAttitude);
  const inferior = fn(opposite(dominantLetter), otherAttitude);
  return {
    code,
    dominant,
    auxiliary,
    tertiary,
    inferior,
    opposing: flipped(dominant),
    criticalElder: flipped(auxiliary),
    trickster: flipped(tertiary),
    transformer: flipped(inferior),
  };
}

/** `code` with the letter of `axis` flipped to its other pole. */
function flipLetter(code: string, axis: (typeof CODE_AXES)[number]): string {
  const position = CODE_AXES.indexOf(axis);
  const [high, low] = POLES[axis];
  const letter = code.charAt(position) === high ? low : high;
  return code.slice(0, position) + letter + code.slice(position + 1);
}

/** The pair whose letter is the dominant: an E code's outward pair, an I code's inward one. */
function dominantAxis(code: string): 'NS' | 'FT' {
  const judgingOutward = code.charAt(3) === 'J';
  const extravert = code.charAt(0) === 'E';
  return judgingOutward === extravert ? 'FT' : 'NS';
}

/** The least confident of `axes` (the smallest distance), ties going F/T, then J/P, N/S, E/I. */
function leastConfident(
  axes: readonly (typeof CODE_AXES)[number][],
  letters: Readonly<Record<Axis, LetterReading>>,
): (typeof CODE_AXES)[number] | undefined {
  const tieOrder = ['FT', 'JP', 'NS', 'EI'] as const;
  const away = (axis: Axis) => {
    const { percentile, distance } = letters[axis];
    return percentile === null ? distance * 25 : Math.abs(percentile - 50);
  };
  return [...axes].sort((a, b) => away(a) - away(b) || tieOrder.indexOf(a) - tieOrder.indexOf(b))[0];
}

/** A facet's score by key, or `undefined` when it isn't scored. */
type FacetLookup = (facet: string) => number | undefined;

/** A letter's index and what it rests on, or `null` when a score it needs is missing. */
function letterIndex(
  source: LetterSource,
  facetScore: FacetLookup,
  domainScore: (domain: string) => number | undefined,
): { index: number; basedOn: Evidence[] } | null {
  if ('domain' in source) {
    const score = domainScore(source.domain);
    return score === undefined ? null : { index: score, basedOn: [cite('domain', source.domain, score)] };
  }
  let sum = 0;
  let weights = 0;
  const basedOn: Evidence[] = [];
  for (const { facet, weight } of source.facets) {
    const score = facetScore(facet);
    if (score === undefined) return null;
    sum += weight * score;
    weights += weight;
    basedOn.push(cite('facet', facet, score));
  }
  return weights === 0 ? null : { index: tidy(sum / weights), basedOn };
}

/** The norm table of a letter's index: its own, else its domain's, else none. */
function indexTable(axis: Axis, source: LetterSource, norms: PersonalityNorms | undefined): NormTable | undefined {
  return norms?.indices?.[axis] ?? ('domain' in source ? norms?.domains?.[source.domain] : undefined);
}

/** Reads one letter. */
function readLetter(
  axis: Axis,
  source: LetterSource,
  level: Level,
  midpoint: number,
  facetScore: FacetLookup,
  domainScore: (domain: string) => number | undefined,
  norms: PersonalityNorms | undefined,
): LetterReading | null {
  const found = letterIndex(source, facetScore, domainScore);
  if (!found) return null;
  const { index, basedOn } = found;
  const table = indexTable(axis, source, norms);
  const percentile = table ? percentileOf(index, table) : null;
  const distance = tidy(Math.abs(index - midpoint));
  const [high, low] = POLES[axis];
  const side = percentile === null ? index - midpoint : percentile - 50;
  const atMidpoint = Math.abs(side) < 1e-9;
  const lean = atMidpoint ? MIDPOINT_LEAN[axis] : side > 0 ? high : low;
  const band = BALANCED_BAND[level] + (axis === 'FT' ? FT_EXTRA_BAND : 0);
  let confidence = percentile === null ? rawConfidence(distance, band) : normedConfidence(percentile, axis);
  const disagreeing: string[] = [];
  if (level === 'advanced' && 'facets' in source && confidence !== 'balanced') {
    const heaviest = Math.max(...source.facets.map((entry) => entry.weight));
    for (const { facet, weight } of source.facets) {
      const score = facetScore(facet);
      if (weight < 2 || weight < heaviest || score === undefined) continue;
      const against = lean === high ? atMost(score, midpoint - 0.5) : atLeast(score, midpoint + 0.5);
      if (against) disagreeing.push(facet);
    }
    if (disagreeing.length > 0) confidence = dropOne(confidence);
  }
  if (axis === 'FT' && confidence === 'strong') confidence = 'clear';
  if (level === 'basic' && confidence === 'strong') confidence = 'clear';
  return {
    axis,
    index,
    distance,
    lean,
    atMidpoint,
    percentile,
    balanced: confidence === 'balanced',
    confidence,
    leanPercent: Math.round(percentile === null ? 50 + 25 * distance : Math.max(percentile, 100 - percentile)),
    disagreeing,
    basedOn: [
      cite('index', axis, index),
      ...(percentile === null ? [] : [cite('index-percentile', axis, percentile)]),
      ...basedOn,
    ],
  };
}

/** A function's anchor score: the mean of its scored anchor facets, reversed ones counted as `min + max − score`. */
function anchorScore(anchors: readonly AnchorFacet[], facetScore: FacetLookup, scale: Scale): number | null {
  const values: number[] = [];
  for (const { facet, reverse } of anchors) {
    const score = facetScore(facet);
    if (score !== undefined) values.push(reverse ? scale.min + scale.max - score : score);
  }
  return mean(values);
}

/** A function's anchor percentile: the mean of its anchor facets' percentiles, `null` unless all are normed. */
function anchorPercentile(anchors: readonly AnchorFacet[], facetPercentile: FacetLookup): number | null {
  const values: number[] = [];
  for (const { facet, reverse } of anchors) {
    const percentile = facetPercentile(facet);
    if (percentile === undefined) return null;
    values.push(reverse ? 100 - percentile : percentile);
  }
  const average = mean(values);
  return average === null ? null : Math.round(average * 10) / 10;
}

/** Whether a function's anchor counts as high: its percentile at the 60th or above when normed, else `≥ midpoint + b`. */
function anchorHigh(anchor: number | null, percentile: number | null, threshold: number): boolean {
  if (percentile !== null) return atLeast(percentile, NORMED.anchorHigh);
  return anchor !== null && atLeast(anchor, threshold);
}

/** What the lens reads: the facet and domain scores, and the facet percentiles when normed. */
interface LensInputs {
  readonly facetScore: FacetLookup;
  readonly facetPercentile: FacetLookup;
  readonly domainScore: (domain: string) => number | undefined;
  readonly norms: PersonalityNorms | undefined;
}

/** The lens, or `null` when any index can't be computed. */
function readLens(key: PersonalityKey, level: Level, inputs: LensInputs): TypeLens | null {
  const { facetScore, facetPercentile, domainScore, norms } = inputs;
  const midpoint = (key.scale.min + key.scale.max) / 2;
  const axes: Axis[] = ['EI', 'NS', 'FT', 'JP', 'AT'];
  const read = axes.map((axis) =>
    readLetter(axis, key.lens.sources[axis], level, midpoint, facetScore, domainScore, norms),
  );
  if (read.some((letter) => letter === null)) return null;
  const letters = Object.fromEntries(read.map((letter) => [letter?.axis, letter])) as Record<Axis, LetterReading>;
  const band = BALANCED_BAND[level];
  const balanced = CODE_AXES.filter((axis) => letters[axis].balanced);
  const leaningCode = CODE_AXES.map((axis) => letters[axis].lean).join('');
  const code = CODE_AXES.map((axis) => (letters[axis].balanced ? 'x' : letters[axis].lean)).join('');
  const suffix = letters.AT.balanced ? null : (letters.AT.lean as 'A' | 'T');
  const anchors = Object.fromEntries(
    FUNCTION_CODES.map((code) => [code, anchorScore(key.lens.anchors[code], facetScore, key.scale)]),
  ) as Record<FunctionCode, number | null>;
  const anchorPercentiles = Object.fromEntries(
    FUNCTION_CODES.map((code) => [code, anchorPercentile(key.lens.anchors[code], facetPercentile)]),
  ) as Record<FunctionCode, number | null>;
  const stackOf = functionStack(leaningCode);
  const neighbourAxis = leastConfident(CODE_AXES, letters) ?? 'FT';

  const gating = (['EI', 'JP', dominantAxis(leaningCode)] as const).filter((axis) => letters[axis].balanced);
  const gatingFlip = leastConfident(gating, letters);
  const dominant: DominantReading =
    gatingFlip === undefined
      ? { shown: true, function: stackOf.dominant, anchor: anchors[stackOf.dominant] }
      : { shown: false, between: [stackOf.dominant, functionStack(flipLetter(leaningCode, gatingFlip)).dominant] };

  let stack: StackReading | null = null;
  let shadow: ShadowReading | null = null;
  let grip: GripReading | null = null;
  if (level === 'advanced') {
    const [only] = balanced;
    if (balanced.length === 0) stack = { kind: 'one', stack: stackOf };
    else if (balanced.length === 1 && only)
      stack = { kind: 'two-close', balanced: only, stacks: [stackOf, functionStack(flipLetter(leaningCode, only))] };
    else stack = { kind: 'none', balanced };

    shadow =
      balanced.length === 0
        ? {
            shown: true,
            positions: (
              [
                ['opposing', stackOf.opposing],
                ['critical-elder', stackOf.criticalElder],
                ['trickster', stackOf.trickster],
                ['transformer', stackOf.transformer],
              ] as const
            ).map(([position, code]) => {
              const anchor = anchors[code];
              const percentile = anchorPercentiles[code];
              return {
                position,
                function: code,
                anchor,
                anchorPercentile: percentile,
                softened: anchorHigh(anchor, percentile, midpoint + band),
              };
            }),
          }
        : { shown: false, balanced };

    if (dominant.shown) {
      const inferior = stackOf.inferior;
      const developed = anchorHigh(anchors[inferior], anchorPercentiles[inferior], midpoint + band);
      grip = readGrip(key, inferior, anchors[inferior], developed, midpoint - band, inputs);
    }
  }

  return {
    band,
    letters,
    code,
    suffix,
    leaningCode,
    neighbourCode: flipLetter(leaningCode, neighbourAxis),
    balanced,
    dominant,
    anchors,
    anchorPercentiles,
    stack,
    shadow,
    grip,
  };
}

/** The grip's reading for an inferior function; a stability facet is low at or below `lowAt` raw, or the 30th normed. */
function readGrip(
  key: PersonalityKey,
  inferior: FunctionCode,
  inferiorAnchor: number | null,
  developed: boolean,
  lowAt: number,
  { facetScore, facetPercentile }: LensInputs,
): GripReading {
  const stability = key.facets.filter((facet) => facet.domain === key.stability);
  const low: { facet: string; score: number; percentile: number | null }[] = [];
  for (const { key: facet } of stability) {
    const score = facetScore(facet);
    if (score === undefined) continue;
    const percentile = facetPercentile(facet) ?? null;
    const isLow = percentile === null ? atMost(score, lowAt) : atMost(percentile, NORMED.lowStability);
    if (isLow) low.push({ facet, score, percentile });
  }
  // Array.prototype.sort is stable: equal scores keep the instrument's facet order.
  const shading = low
    .sort((a, b) => (a.percentile ?? a.score) - (b.percentile ?? b.score) || a.score - b.score)
    .slice(0, 2);
  return {
    inferior,
    shading,
    calm: shading.length === 0,
    developed,
    basedOn: [
      ...shading.map((entry) => cite('facet', entry.facet, entry.score)),
      ...(inferiorAnchor === null ? [] : [cite('anchor', inferior, inferiorAnchor)]),
    ],
  };
}

/**
 * Scores the personality test. The level is advanced when an advanced-only item is answered and `allowed` permits
 * it, else basic, scored on the basic items alone (one per facet). A facet needs three quarters of its items (the
 * basic item on basic), a domain all but one of its facets; what falls short is `null`, "not enough answers". With
 * `norms` for the level scored, every facet and domain with a table gets its percentile, and the normed rules apply.
 */
export function scorePersonality(
  key: PersonalityKey,
  answers: Answers,
  options: PersonalityOptions = {},
): PersonalityResult {
  const level = levelOf(key.items, answers, key.scale, options.allowed ?? 'advanced');
  const norms = options.norms?.[level];
  const { min, max } = key.scale;
  const facetTallies = tally(
    key.facets.map((facet) => facet.key),
    key.items,
    answers,
    key.scale,
    level,
    THREE_QUARTERS,
  );
  const facetScores = key.facets.map((facet, i) => ({
    ...facet,
    entry: facetTallies[i],
    score: facetTallies[i]?.mean ?? null,
  }));
  const facetPlaces = placesInProfile(
    facetScores.flatMap((f) => (f.score === null ? [] : [{ key: f.key, score: f.score }])),
  );
  const facets: FacetResult[] = facetScores.map(({ key: facetKey, domain, entry, score }) => {
    const table = norms?.facets?.[facetKey];
    const percentile = score !== null && table ? percentileOf(score, table) : null;
    return {
      key: facetKey,
      domain,
      score,
      percent: score === null ? null : toHundred(score, min, max),
      band: percentile !== null ? bandOfPercentile(percentile) : score === null ? null : bandOf(score),
      percentile,
      place: facetPlaces.get(facetKey) ?? null,
      answered: entry?.answered ?? 0,
      total: entry?.total ?? 0,
    };
  });
  const scored = new Map<string, number>();
  const percentiles = new Map<string, number>();
  for (const facet of facets) {
    if (facet.score !== null) scored.set(facet.key, facet.score);
    if (facet.percentile !== null) percentiles.set(facet.key, facet.percentile);
  }
  const facetScore: FacetLookup = (facet) => scored.get(facet);
  const facetPercentile: FacetLookup = (facet) => percentiles.get(facet);

  const domainMeans = key.domains.map((domain) => {
    const own = facets.filter((facet) => facet.domain === domain);
    const values = own.flatMap((facet) => (facet.score === null ? [] : [facet.score]));
    const score = own.length > 0 && values.length >= Math.max(1, own.length - 1) ? mean(values) : null;
    return { domain, score, facetsScored: values.length };
  });
  const domainPlaces = placesInProfile(
    domainMeans.flatMap((d) => (d.score === null ? [] : [{ key: d.domain, score: d.score }])),
  );
  const domains: DomainResult[] = domainMeans.map(({ domain, score, facetsScored }) => {
    const table = norms?.domains?.[domain];
    const percentile = score !== null && table ? percentileOf(score, table) : null;
    return {
      key: domain,
      score,
      percent: score === null ? null : toHundred(score, min, max),
      band: percentile !== null ? bandOfPercentile(percentile) : score === null ? null : bandOf(score),
      percentile,
      place: domainPlaces.get(domain) ?? null,
      facetsScored,
    };
  });
  const domainScores = new Map<string, number>();
  for (const domain of domains) if (domain.score !== null) domainScores.set(domain.key, domain.score);
  const domainScore = (domain: string) => domainScores.get(domain);

  const aspects: AspectResult[] =
    level === 'advanced'
      ? (key.aspects ?? []).map((aspect) => {
          const values = aspect.facets.flatMap((facet) => {
            const score = facetScore(facet);
            return score === undefined ? [] : [score];
          });
          const score = values.length === aspect.facets.length ? mean(values) : null;
          return { key: aspect.key, domain: aspect.domain, score, band: score === null ? null : bandOf(score) };
        })
      : [];

  const lens = readLens(key, level, { facetScore, facetPercentile, domainScore, norms });
  const scoredFacets = facets.flatMap((facet) => (facet.score === null ? [] : [{ ...facet, score: facet.score }]));

  // Top strengths: ties go to the higher domain score, then the instrument's facet order.
  const topStrengths = scoredFacets
    .filter((facet) => atLeast(facet.score, STRENGTH_AT))
    .map((facet, index) => ({ facet, index, domain: domainScore(facet.domain) ?? 0 }))
    .sort((a, b) => b.facet.score - a.facet.score || b.domain - a.domain || a.index - b.index)
    .slice(0, 3)
    .map(({ facet }) => ({ facet: facet.key, score: facet.score }));

  let overused: OverusedStrengths | null = null;
  let blindSpots: BlindSpots | null = null;
  if (level === 'advanced') {
    // Normed, a facet is overused at the 85th percentile and ranked by it; a facet without a table keeps the raw rule.
    const high = orderByScore(
      scoredFacets.flatMap((facet) => {
        if (facet.percentile !== null)
          return atLeast(facet.percentile, NORMED.overused) ? [{ key: facet.key, score: 100 + facet.percentile }] : [];
        return atLeast(facet.score, OVERUSED_AT) ? [{ key: facet.key, score: facet.score }] : [];
      }),
    ).slice(0, 3);
    const dominant = lens?.dominant;
    const dominantPercentile = dominant?.shown ? (lens?.anchorPercentiles[dominant.function] ?? null) : null;
    const dominantHigh =
      dominant?.shown === true &&
      (dominantPercentile !== null
        ? atLeast(dominantPercentile, NORMED.overused)
        : dominant.anchor !== null && atLeast(dominant.anchor, OVERUSED_AT));
    overused = {
      facets: high.map((facet) => ({
        facet,
        score: scored.get(facet) ?? 0,
        percentile: percentiles.get(facet) ?? null,
      })),
      dominantAlsoHigh: high.length > 0 && dominantHigh,
    };
    const low = scoredFacets
      .filter((facet) => atMost(facet.score, BLIND_SPOT_AT))
      .sort((a, b) => a.score - b.score)
      .slice(0, 3)
      .map((facet) => ({ facet: facet.key, score: facet.score }));
    const stack = lens?.stack;
    blindSpots = {
      facets: low,
      lessPractised: stack?.kind === 'one' ? [stack.stack.tertiary, stack.stack.inferior] : [],
    };
  }

  return {
    level,
    normed: norms !== undefined,
    answered: answeredCount(key.items, answers, key.scale, level),
    total: key.items.filter((item) => level === 'advanced' || item.basic === true).length,
    facets,
    domains,
    aspects,
    lens,
    topStrengths,
    overused,
    blindSpots,
  };
}
