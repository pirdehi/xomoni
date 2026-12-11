// The brand perception test's scoring (#618): the self view (basic: keep, grow into, let go, the attribute gaps and the
// hypotheses to test), and with raters (advanced) the Johari panes, the meta-perception, the gap table with its flags
// and its trust side, the relationship groups, the story themes and the brand-equity comparison. Pure.
//
// Release rules are part of the scoring, not of the page: nothing from raters exists in a result under three raters,
// a relationship group shows only with three or more, and a rater word counts only when picked by at least
// max(2, 25% of raters). Raters are the ones who completed the form and haven't withdrawn: the caller passes no others.
import { type Answers, type PlainItem, type Scale, TWO_THIRDS, tally } from './likert';
import { type Evidence, atLeast, cite, mean, tidy, toHundred } from './math';

/** Who judges an attribute better: others for observable and evaluative ones, the person for inner ones. */
export type AttributeType = 'observable' | 'evaluative' | 'inner';

/** The perception test as its scorer needs it. */
export interface PerceptionKey {
  /** The attributes with their type, in order (the order that breaks ties last). */
  readonly attributes: readonly { readonly key: string; readonly type: AttributeType }[];
  /** The shared word list, in order; an evaluative word in the blind pane gets its own note. */
  readonly adjectives: readonly { readonly key: string; readonly type?: 'observable' | 'evaluative' }[];
  /** The attribute rating scale (1–7). */
  readonly scale: Scale;
}

/** The person's own view. */
export interface SelfView {
  /** "How I'm seen now" words. */
  readonly seenNow: readonly string[];
  /** "How I want to be seen" words. */
  readonly want: readonly string[];
  /** Each attribute's own ratings, now and want. */
  readonly ratings: Readonly<
    Record<string, { readonly now?: number | null; readonly want?: number | null } | undefined>
  >;
  /** Advanced: the five words the person predicts raters will pick. */
  readonly predicted?: readonly string[];
}

/** One rater's completed answers. */
export interface RaterAnswer {
  /** Work, client, personal or online. */
  readonly relationship: string;
  /** How well they know the work, 1 (Barely) to 5 (Very well). */
  readonly acquaintance?: number | null;
  readonly adjectives: readonly string[];
  /** Each attribute's rating; `null` or missing is "Can't say". */
  readonly ratings: Readonly<Record<string, number | null | undefined>>;
}

/** Nothing from raters is shown under this many. */
export const RATER_MINIMUM = 3;
/** A relationship group shows on its own with at least this many. */
export const GROUP_MINIMUM = 3;
/** A gap flag needs this many raters on the attribute. */
export const FLAG_MINIMUM = 3;
/** A flag needs a difference of a whole point on the 1–7 scale; a split view a spread of four. */
export const FLAG_POINTS = 1;
/** See `FLAG_POINTS`. */
export const SPLIT_SPREAD = 4;
/** A self-view equity score more than this above the matching rater view is "a gap to check". */
export const EQUITY_GAP = 25;

/** The raters a word needs to count: at least two, or a quarter of the raters, whichever is larger. */
export function wordThreshold(raters: number): number {
  return Math.max(2, Math.ceil(0.25 * raters));
}

/** A rating on the scale, or `undefined`. */
function ratingOf(value: number | null | undefined, scale: Scale): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= scale.min && value <= scale.max
    ? value
    : undefined;
}

/** The words of `picked` on the list, once each, in the list's order. */
function listed(key: PerceptionKey, picked: readonly string[]): string[] {
  const set = new Set(picked);
  return key.adjectives.map((a) => a.key).filter((word) => set.has(word));
}

const TYPE_ORDER: Readonly<Record<AttributeType, number>> = { evaluative: 0, observable: 1, inner: 2 };

// ── The self view (basic) ───────────────────────────────────────────────────────────────────────────────────────────

/** One attribute's own gap, want − now. */
export interface SelfGap {
  readonly attribute: string;
  readonly type: AttributeType;
  readonly now: number;
  readonly want: number;
  readonly gap: number;
}

/** The self-only result. */
export interface SelfResult {
  /** In both the now and the want words. */
  readonly keep: readonly string[];
  /** In the want words only. */
  readonly growInto: readonly string[];
  /** In the now words only. */
  readonly letGo: readonly string[];
  /** The three largest gaps of 2 or more; with none, the largest gap of 1. Ties: evaluative, observable, inner. */
  readonly gaps: readonly SelfGap[];
  /** The three hypotheses to test with raters; a part is `null` when nothing feeds it. */
  readonly hypotheses: {
    readonly keepWord: string | null;
    readonly evaluativeGap: string | null;
    readonly growWord: string | null;
  };
  /** The attribute the person rates highest now (ties in attribute order), the positioning's difference. */
  readonly topNow: string | null;
}

/** The self view: the word lists, the attribute gaps and the hypotheses to test with raters. */
export function selfView(key: PerceptionKey, self: SelfView): SelfResult {
  const now = listed(key, self.seenNow);
  const want = listed(key, self.want);
  const gapsAll = key.attributes.flatMap((attribute, order) => {
    const ratings = self.ratings[attribute.key];
    const n = ratingOf(ratings?.now, key.scale);
    const w = ratingOf(ratings?.want, key.scale);
    if (n === undefined || w === undefined) return [];
    return [{ order, gap: { attribute: attribute.key, type: attribute.type, now: n, want: w, gap: w - n } }];
  });
  const byGap = [...gapsAll].sort(
    (a, b) => b.gap.gap - a.gap.gap || TYPE_ORDER[a.gap.type] - TYPE_ORDER[b.gap.type] || a.order - b.order,
  );
  const large = byGap.filter((entry) => entry.gap.gap >= 2).slice(0, 3);
  const gaps = (large.length > 0 ? large : byGap.filter((entry) => entry.gap.gap === 1).slice(0, 1)).map((e) => e.gap);
  const evaluative = byGap.find((entry) => entry.gap.type === 'evaluative' && entry.gap.gap > 0);
  const topNow = [...gapsAll].sort((a, b) => b.gap.now - a.gap.now || a.order - b.order)[0];
  return {
    keep: now.filter((word) => want.includes(word)),
    growInto: want.filter((word) => !now.includes(word)),
    letGo: now.filter((word) => !want.includes(word)),
    gaps,
    hypotheses: {
      keepWord: now.find((word) => want.includes(word)) ?? null,
      evaluativeGap: evaluative?.gap.attribute ?? null,
      growWord: want.find((word) => !now.includes(word)) ?? null,
    },
    topNow: topNow?.gap.attribute ?? null,
  };
}

// ── With raters (advanced) ──────────────────────────────────────────────────────────────────────────────────────────

/** A word and the number of raters who picked it. */
export interface WordCount {
  readonly word: string;
  readonly count: number;
}

/** The Johari panes, each word with its rater count. */
export interface JohariWindow {
  /** In the self words and counting for raters: the clearest brand signal. */
  readonly open: readonly WordCount[];
  /** Counting for raters, not in the self words. */
  readonly blind: readonly WordCount[];
  /** In the self words, picked by fewer raters than the threshold: not seen yet, not proven false. */
  readonly hidden: readonly WordCount[];
  /** In the want words, not counting for raters. */
  readonly desiredNotVisible: readonly WordCount[];
  /** In the want words and counting for raters: already landing. */
  readonly desiredVisible: readonly WordCount[];
}

/** A flag on a gap-table row. */
export type GapFlag = 'seen-more' | 'seen-less' | 'feel-more-than-show' | 'growth' | 'split';

/** One attribute's row of the gap table. */
export interface GapRow {
  readonly attribute: string;
  readonly type: AttributeType;
  /** Who usually judges this more accurately. */
  readonly trust: 'others' | 'self';
  readonly now: number | null;
  readonly want: number | null;
  /** The raters' mean, `null` when none rated it. */
  readonly others: number | null;
  readonly spread: { readonly min: number; readonly max: number } | null;
  /** Raters who rated it (not "Can't say"). */
  readonly n: number;
  /** At least three ratings: only then can a row flag. */
  readonly enough: boolean;
  readonly flags: readonly GapFlag[];
  /** The mean of each shown relationship group's raters who rated it. */
  readonly groups: readonly { readonly relationship: string; readonly mean: number | null }[];
}

/** The meta-perception: predicted words that count for raters, out of the predictions. */
export interface Prediction {
  readonly hits: number;
  readonly of: number;
  /** 4–5 hits: read well; 2–3: read in part; 0–1: others see differently. */
  readonly reading: 'well' | 'part' | 'differently';
}

/** The rater results, or a hold until enough raters answered. */
export type RatersResult =
  | { readonly released: false; readonly raters: number; readonly needed: number }
  | {
      readonly released: true;
      readonly raters: number;
      /** 3–4 early read, 5–7 moderate, 8+ firmer; one lower when most raters know the work barely or a little. */
      readonly confidence: 'early' | 'moderate' | 'firmer';
      readonly lowAcquaintance: boolean;
      readonly meanAcquaintance: number | null;
      /** Relationship groups of three or more, in the order first met. */
      readonly groups: readonly { readonly relationship: string; readonly raters: number }[];
      /** Raters in smaller groups, merged into the total with no label. */
      readonly merged: number;
      readonly wordThreshold: number;
      readonly johari: JohariWindow;
      /** The three words most picked by raters, among those that count. */
      readonly topWords: readonly WordCount[];
      /** Evaluative words in the blind pane: others are often better judges of these. */
      readonly evaluativeBlind: readonly string[];
      readonly prediction: Prediction | null;
      /** Flagged growth gaps first, largest first; then the other flagged rows; then the rest. */
      readonly gapTable: readonly GapRow[];
      /** The attribute with the highest raters' mean among rows with enough ratings. */
      readonly highestOthers: string | null;
      readonly basedOn: readonly Evidence[];
    };

/** A confidence label one level lower. */
function lower(label: 'early' | 'moderate' | 'firmer'): 'early' | 'moderate' | 'firmer' {
  return label === 'firmer' ? 'moderate' : 'early';
}

/** What the raters' view is read from: their answers counted, never one rater's answer. */
interface RaterTallies {
  /** How many raters answered. */
  readonly n: number;
  /** How many raters picked each word on the list. */
  readonly words: ReadonlyMap<string, number>;
  /** The relationship groups of three or more, in order, with how many raters each. */
  readonly groups: readonly { readonly relationship: string; readonly raters: number }[];
  /** Each attribute's ratings: how many, their mean, lowest and highest, and each shown group's mean. */
  readonly ratings: (attribute: string) => {
    readonly n: number;
    readonly mean: number | null;
    readonly spread: { readonly min: number; readonly max: number } | null;
    readonly groups: ReadonlyMap<string, number | null>;
  };
  readonly meanAcquaintance: number | null;
  readonly lowAcquaintance: boolean;
}

/** The raters' view from their tallies: the words' panes, the gap table, the groups and the confidence. */
function viewOf(key: PerceptionKey, self: SelfView, t: RaterTallies): RatersResult {
  const { n, words: counts } = t;
  const order = new Map(key.adjectives.map((a, i) => [a.key, i]));
  const threshold = wordThreshold(n);
  const counting = (word: string) => (counts.get(word) ?? 0) >= threshold;
  const withCount = (words: readonly string[]): WordCount[] =>
    words
      .map((word) => ({ word, count: counts.get(word) ?? 0 }))
      .sort((a, b) => b.count - a.count || (order.get(a.word) ?? 0) - (order.get(b.word) ?? 0));
  const now = listed(key, self.seenNow);
  const want = listed(key, self.want);
  const ratersWords = [...counts.keys()].filter(counting);
  const blind = ratersWords.filter((word) => !now.includes(word));
  const johari: JohariWindow = {
    open: withCount(now.filter(counting)),
    blind: withCount(blind),
    hidden: withCount(now.filter((word) => !counting(word))),
    desiredNotVisible: withCount(want.filter((word) => !counting(word))),
    desiredVisible: withCount(want.filter(counting)),
  };
  const evaluative = new Set(key.adjectives.filter((a) => a.type === 'evaluative').map((a) => a.key));

  let prediction: Prediction | null = null;
  if (self.predicted && self.predicted.length > 0) {
    const predicted = listed(key, self.predicted);
    const hits = predicted.filter(counting).length;
    prediction = { hits, of: predicted.length, reading: hits >= 4 ? 'well' : hits >= 2 ? 'part' : 'differently' };
  }

  const rows = key.attributes.map((attribute, index) => {
    const own = self.ratings[attribute.key];
    const nowRating = ratingOf(own?.now, key.scale) ?? null;
    const wantRating = ratingOf(own?.want, key.scale) ?? null;
    const given = t.ratings(attribute.key);
    const others = given.mean;
    const enough = given.n >= FLAG_MINIMUM;
    const flags: GapFlag[] = [];
    if (enough && others !== null) {
      if (nowRating !== null && atLeast(others - nowRating, FLAG_POINTS)) flags.push('seen-more');
      if (nowRating !== null && atLeast(nowRating - others, FLAG_POINTS))
        flags.push(attribute.type === 'inner' ? 'feel-more-than-show' : 'seen-less');
      if (wantRating !== null && atLeast(wantRating - others, FLAG_POINTS)) flags.push('growth');
      if (given.spread && given.spread.max - given.spread.min >= SPLIT_SPREAD) flags.push('split');
    }
    const row: GapRow = {
      attribute: attribute.key,
      type: attribute.type,
      trust: attribute.type === 'inner' ? 'self' : 'others',
      now: nowRating,
      want: wantRating,
      others,
      spread: given.spread,
      n: given.n,
      enough,
      flags,
      groups: t.groups.map(({ relationship }) => ({ relationship, mean: given.groups.get(relationship) ?? null })),
    };
    return { row, index, growth: flags.includes('growth') ? tidy((wantRating ?? 0) - (others ?? 0)) : null };
  });
  const tier = (r: (typeof rows)[number]) => (r.growth !== null ? 0 : r.row.flags.length > 0 ? 1 : 2);
  const gapTable = [...rows]
    .sort(
      (a, b) =>
        tier(a) - tier(b) ||
        (tier(a) === 0 ? (b.growth ?? 0) - (a.growth ?? 0) || TYPE_ORDER[a.row.type] - TYPE_ORDER[b.row.type] : 0) ||
        a.index - b.index,
    )
    .map((r) => r.row);
  const highest = rows
    .filter((r) => r.row.enough && r.row.others !== null)
    .sort((a, b) => (b.row.others ?? 0) - (a.row.others ?? 0) || a.index - b.index)[0];
  const base = n >= 8 ? 'firmer' : n >= 5 ? 'moderate' : 'early';

  return {
    released: true,
    raters: n,
    confidence: t.lowAcquaintance ? lower(base) : base,
    lowAcquaintance: t.lowAcquaintance,
    meanAcquaintance: t.meanAcquaintance,
    groups: t.groups,
    merged: n - t.groups.reduce((sum, g) => sum + g.raters, 0),
    wordThreshold: threshold,
    johari,
    topWords: withCount(ratersWords).slice(0, 3),
    evaluativeBlind: blind
      .filter((word) => evaluative.has(word))
      .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)),
    prediction,
    gapTable,
    highestOthers: highest?.row.attribute ?? null,
    basedOn: [
      cite('raters', 'completed', n),
      ...rows.flatMap((r) =>
        r.row.enough && r.row.others !== null ? [cite('others', r.row.attribute, r.row.others)] : [],
      ),
    ],
  };
}

/**
 * The raters' view against the person's own, from each rater's answers. Under three raters nothing from them is
 * returned. Words count at `wordThreshold(n)` raters (2 for 3–8, 3 for 9–10); a row flags only with three ratings; an
 * inner attribute is never "seen less than you think", but "you feel this more than you show it". The website reads
 * raters pooled by the database instead ({@link ratersFromPool}); this is the scoring's reference.
 */
export function ratersView(key: PerceptionKey, self: SelfView, raters: readonly RaterAnswer[]): RatersResult {
  const n = raters.length;
  if (n < RATER_MINIMUM) return { released: false, raters: n, needed: RATER_MINIMUM };

  const counts = new Map<string, number>();
  for (const rater of raters)
    for (const word of listed(key, rater.adjectives)) counts.set(word, (counts.get(word) ?? 0) + 1);
  const byGroup = new Map<string, RaterAnswer[]>();
  for (const rater of raters) byGroup.set(rater.relationship, [...(byGroup.get(rater.relationship) ?? []), rater]);
  const shownGroups = [...byGroup].filter(([, members]) => members.length >= GROUP_MINIMUM);
  const ratingsOf = (members: readonly RaterAnswer[], attribute: string) =>
    members.flatMap((r) => {
      const v = ratingOf(r.ratings[attribute], key.scale);
      return v === undefined ? [] : [v];
    });
  const acquaintances = raters.flatMap((r) => {
    const v = ratingOf(r.acquaintance, { min: 1, max: 5 });
    return v === undefined ? [] : [v];
  });

  return viewOf(key, self, {
    n,
    words: counts,
    groups: shownGroups.map(([relationship, members]) => ({ relationship, raters: members.length })),
    ratings: (attribute) => {
      const given = ratingsOf(raters, attribute);
      return {
        n: given.length,
        mean: mean(given),
        spread: given.length > 0 ? { min: Math.min(...given), max: Math.max(...given) } : null,
        groups: new Map(
          shownGroups.map(([relationship, members]) => [relationship, mean(ratingsOf(members, attribute))]),
        ),
      };
    },
    meanAcquaintance: mean(acquaintances),
    lowAcquaintance: acquaintances.filter((v) => v <= 2).length > n / 2,
  });
}

/**
 * The raters' answers as the database pools them (#637, `brand_rater_aggregate`): counts and means, never one rater's
 * answer. A mean, a range and a group's mean come only from three ratings or more, and a group shows only with three.
 */
export interface PooledRaters {
  /** How many raters answered. */
  readonly raters: number;
  /** The relationship groups of three or more, in order, with how many raters each; the rest are merged. */
  readonly groups: readonly { readonly relationship: string; readonly raters: number }[];
  /** How many picked each word. */
  readonly words: Readonly<Record<string, number>>;
  /** Each rated attribute, by key. */
  readonly ratings: Readonly<
    Record<
      string,
      | {
          /** Raters who rated it (not "Can't say"). */
          readonly rated: number;
          readonly mean?: number;
          readonly lowest?: number;
          readonly highest?: number;
          /** Each shown group's mean. */
          readonly groups: readonly { readonly relationship: string; readonly mean: number }[];
        }
      | undefined
    >
  >;
  /** The mean of how well they know the work, 1 (Barely) to 5 (Very well), from three answers. */
  readonly meanAcquaintance: number | null;
}

/** A pooled mean within `scale`, or `null`: the pool rounds a mean to one decimal, so it needn't be a whole point. */
function pooledMean(value: number | undefined, scale: Scale): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= scale.min && value <= scale.max ? value : null;
}

/**
 * The raters' view against the person's own, from the database's pooled view of a closed round (#637). As
 * {@link ratersView}, with what pooling leaves out: an attribute rated by fewer than three has no mean and no range
 * (never shown, never flagged), a group's mean needs three of its raters, and the raters know the work little when
 * their mean is at most 2 ("A little"), since how many answered 1 or 2 isn't pooled.
 */
export function ratersFromPool(key: PerceptionKey, self: SelfView, pool: PooledRaters): RatersResult {
  const n = Math.max(0, Math.floor(pool.raters));
  if (n < RATER_MINIMUM) return { released: false, raters: n, needed: RATER_MINIMUM };
  const listedWords = new Set(key.adjectives.map((a) => a.key));
  const words = new Map(
    Object.entries(pool.words).filter(([word, count]) => listedWords.has(word) && Number.isInteger(count) && count > 0),
  );
  const groups = pool.groups.filter((g) => Number.isInteger(g.raters) && g.raters >= GROUP_MINIMUM);
  const acquaintance = pooledMean(pool.meanAcquaintance ?? undefined, { min: 1, max: 5 });
  return viewOf(key, self, {
    n,
    words,
    groups,
    ratings: (attribute) => {
      const r = pool.ratings[attribute];
      const rated = r && Number.isInteger(r.rated) ? Math.max(0, r.rated) : 0;
      const enough = rated >= FLAG_MINIMUM;
      const low = enough ? pooledMean(r?.lowest, key.scale) : null;
      const high = enough ? pooledMean(r?.highest, key.scale) : null;
      return {
        n: rated,
        mean: enough ? pooledMean(r?.mean, key.scale) : null,
        spread: low !== null && high !== null && low <= high ? { min: low, max: high } : null,
        groups: new Map((enough ? (r?.groups ?? []) : []).map((g) => [g.relationship, pooledMean(g.mean, key.scale)])),
      };
    },
    meanAcquaintance: acquaintance,
    lowAcquaintance: acquaintance !== null && acquaintance <= 2,
  });
}

// ── Story themes ────────────────────────────────────────────────────────────────────────────────────────────────────

/** One rater story with the themes it was tagged with (by the brand AI, from a fixed codebook). */
export interface TaggedStory {
  readonly rater: string;
  readonly themes: readonly string[];
}

/** The themes shown (carried by stories from two raters or more) and the ones only mentioned. */
export interface StoryThemes {
  readonly shown: readonly { readonly theme: string; readonly stories: number; readonly raters: number }[];
  readonly alsoMentioned: readonly string[];
}

/** The story themes: a theme is shown when at least two stories from different raters carry it, most stories first. */
export function storyThemes(stories: readonly TaggedStory[]): StoryThemes {
  const tallyOf = new Map<string, { stories: number; raters: Set<string>; first: number }>();
  stories.forEach((story, index) => {
    for (const theme of new Set(story.themes)) {
      const entry = tallyOf.get(theme) ?? { stories: 0, raters: new Set<string>(), first: index };
      entry.stories += 1;
      entry.raters.add(story.rater);
      tallyOf.set(theme, entry);
    }
  });
  const all = [...tallyOf].map(([theme, entry]) => ({ theme, ...entry }));
  return {
    shown: all
      .filter((t) => t.raters.size >= 2)
      .sort((a, b) => b.stories - a.stories || a.first - b.first)
      .map((t) => ({ theme: t.theme, stories: t.stories, raters: t.raters.size })),
    alsoMentioned: all.filter((t) => t.raters.size < 2).map((t) => t.theme),
  };
}

// ── Brand equity (self view) ────────────────────────────────────────────────────────────────────────────────────────

/** The equity items as their scorer needs them (appeal, differentiation, recognition). */
export interface EquityKey {
  readonly scale: Scale;
  readonly dimensions: readonly string[];
  readonly items: readonly PlainItem[];
}

/** One equity dimension: the self view on 0–100, the matching rater view, and whether the gap is worth checking. */
export interface EquityScore {
  readonly key: string;
  readonly self: number | null;
  /** The linked attributes' raters' means on 0–100, `(mean − 1) / 6 × 100`, each with three ratings or more. */
  readonly raters: number | null;
  /** The self view is more than 25 points above the raters' view: "a gap to check", never a mistake. */
  readonly gapToCheck: boolean;
}

/**
 * The brand-equity bars (advanced, self view, no comparison group): each dimension needs two thirds of its items. With
 * a released rater result and `links` from each dimension to its attributes, each bar is set beside the raters' view.
 */
export function brandEquity(
  key: EquityKey,
  answers: Answers,
  raters?: RatersResult,
  links: Readonly<Record<string, readonly string[]>> = {},
  attributeScale: Scale = { min: 1, max: 7 },
): readonly EquityScore[] {
  const tallies = tally(key.dimensions, key.items, answers, key.scale, 'advanced', TWO_THIRDS);
  const rows = raters?.released ? raters.gapTable : [];
  return key.dimensions.map((dimension, i) => {
    const raw = tallies[i]?.mean ?? null;
    const selfScore = raw === null ? null : toHundred(raw, key.scale.min, key.scale.max);
    const linked = (links[dimension] ?? []).flatMap((attribute) => {
      const row = rows.find((r) => r.attribute === attribute);
      return row?.enough && row.others !== null ? [toHundred(row.others, attributeScale.min, attributeScale.max)] : [];
    });
    const ratersScore = mean(linked);
    return {
      key: dimension,
      self: selfScore,
      raters: ratersScore,
      gapToCheck: selfScore !== null && ratersScore !== null && selfScore - ratersScore > EQUITY_GAP + 1e-9,
    };
  });
}
