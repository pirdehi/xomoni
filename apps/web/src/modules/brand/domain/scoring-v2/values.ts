// The values test's scoring (#618): centred value scores on the circle with groups and axes, the quality flags, the
// ranking with joint places, tension pairs and settled trade-offs, the value cards (pile means, convergence, check-ins,
// the top values), the lifestyle profile, meaning and calling, and the unlived life's invitations. Pure.
//
// Values are centred: each value's raw mean minus the person's own mean over every answered item, so the profile shows
// priorities, not intensity. 50 on the display scale is the person's own average, never a population midpoint.
import {
  type Answers,
  type Level,
  type PlainItem,
  type Scale,
  THREE_QUARTERS,
  answerOf,
  answeredCount,
  itemsAt,
  levelOf,
  tally,
} from './likert';
import { type Evidence, EPSILON, atLeast, atMost, cite, clamp, mean, round1, standardDeviation, tidy } from './math';

/** A value on the circle, with its higher-order group; `null` for a bridge value (hedonism), reported alone. */
export interface ValueDefinition {
  readonly key: string;
  readonly group: string | null;
}

/** A pair of opposing values, and how strongly they pull apart. */
export interface TensionPair {
  readonly a: string;
  readonly b: string;
  readonly strength: 'strong' | 'moderate';
}

/** The values questionnaire as its scorer needs it. Items' `dimension` is their value. */
export interface ValuesKey {
  readonly scale: Scale;
  /** The values in circle order (the order that breaks ties last). */
  readonly values: readonly ValueDefinition[];
  /** The higher-order groups, in order. */
  readonly groups: readonly string[];
  /** Each axis: its positive group minus its negative group. */
  readonly axes: readonly { readonly key: string; readonly positive: string; readonly negative: string }[];
  readonly tensionPairs: readonly TensionPair[];
  readonly items: readonly PlainItem[];
}

/** A card's pile: very important (3 points), important (2) or less important (1). */
export type Pile = 'very' | 'important' | 'less';

/** Points per pile. */
export const PILE_POINTS: Readonly<Record<Pile, number>> = { very: 3, important: 2, less: 1 };

/** A value card: its key, the value it maps to, and whether the basic deck holds it. */
export interface ValueCard {
  readonly key: string;
  readonly value: string;
  readonly basic?: boolean;
}

/** The card sort: the deck, each sorted card's pile, and the ranked top cards in order. */
export interface CardSort {
  readonly deck: readonly ValueCard[];
  readonly piles: Readonly<Record<string, Pile | undefined>>;
  readonly ranked: readonly string[];
}

/** How many cards are ranked, and how many top values are listed, on each level. */
export const TOP_COUNT: Readonly<Record<Level, number>> = { basic: 3, advanced: 5 };

/** Centred scores this close or closer share a place ("joint"). */
export const JOINT_WITHIN = 0.25;

/** A caveat the circle shows when its rule is met. */
export type ValuesFlag = 'flat-profile' | 'all-high-or-low' | 'straight-lining';

/** One value's result. Unscored values (too few answers) have `null` scores and no place in the ranking. */
export interface ValueScore {
  readonly key: string;
  readonly group: string | null;
  /** The mean answer on the item scale. */
  readonly raw: number | null;
  /** `raw − personal mean`: positive is above the person's own average. */
  readonly centred: number | null;
  /** `50 + 20 × centred`, held within 0–100, one decimal. Never a percentile. */
  readonly display: number | null;
  /** 1 for the top value; `null` when unscored. */
  readonly place: number | null;
  /** The values sharing this one's joint place (within 0.25 by a chain of neighbours), itself excluded. */
  readonly jointWith: readonly string[];
  /** The mean pile points of this value's sorted cards, when the cards were sorted. */
  readonly pileMean: number | null;
}

/** A tension between two values the person ranks high. */
export interface Tension extends TensionPair {
  readonly centredA: number | null;
  readonly centredB: number | null;
  /** Found on the questionnaire, on the ranked cards, or both. */
  readonly source: 'questionnaire' | 'cards' | 'both';
}

/** One ranked card. */
export interface RankedCard {
  readonly card: string;
  readonly value: string;
  /** The value's place in the questionnaire's ranking, `null` when unscored. */
  readonly likertPlace: number | null;
  readonly converges: boolean;
  readonly checkIn: boolean;
}

/** The value cards' result. */
export interface CardsResult {
  readonly ranked: readonly RankedCard[];
  /** Ranked cards whose value is in the questionnaire's top 5 (top 3 on basic). */
  readonly convergence: number;
}

/** The values questionnaire and cards, scored. */
export interface ValuesResult {
  readonly status: 'scored';
  readonly level: Level;
  readonly answered: number;
  readonly total: number;
  /** The person's mean over every answered item (MRAT). */
  readonly personalMean: number;
  /** In circle order. */
  readonly values: readonly ValueScore[];
  /** Scored values from first place to last. */
  readonly ranking: readonly string[];
  readonly groups: readonly { readonly key: string; readonly score: number | null }[];
  readonly axes: readonly { readonly key: string; readonly score: number | null }[];
  readonly flags: readonly ValuesFlag[];
  /** At most two: strong before moderate, then the higher sum of centred scores. */
  readonly tensions: readonly Tension[];
  /** A pair with one value in the top 3 and its partner in the bottom 3: a clear choice, not a tension. */
  readonly settled: readonly { readonly top: string; readonly bottom: string }[];
  /** `null` when no cards were sorted. */
  readonly cards: CardsResult | null;
  /** The top values (3 basic, 5 advanced): the ranked cards' values once each, then the ranking fills the gaps. */
  readonly topValues: readonly string[];
  /** The bottom three of the ranking, last first. */
  readonly bottomValues: readonly string[];
  readonly basedOn: readonly Evidence[];
}

/** Not scorable yet: basic needs every basic item; advanced needs at least one value scored. */
export interface ValuesIncomplete {
  readonly status: 'incomplete';
  readonly level: Level;
  readonly answered: number;
  readonly total: number;
}

/** Flat: the centred scores' range under this, or their standard deviation under `FLAT_SD`. */
export const FLAT_RANGE = 1;
/** See `FLAT_RANGE`. */
export const FLAT_SD = 0.35;
/** All high or all low on the 1–6 scale: a personal mean at or above `ALL_HIGH`, or at or below `ALL_LOW`. */
export const ALL_HIGH = 5.3;
/** See `ALL_HIGH`. */
export const ALL_LOW = 1.7;
/** Straight-lining: this share of the advanced items (30 of 40) given the same answer. */
export const STRAIGHT_LINE_SHARE = 0.75;

/** The scored values ordered, with joint places chained and reordered by pile mean, then circle order. */
function rankValues(scored: readonly { key: string; centred: number; pileMean: number | null; order: number }[]) {
  const sorted = [...scored].sort((a, b) =>
    Math.abs(a.centred - b.centred) < EPSILON ? a.order - b.order : b.centred - a.centred,
  );
  const runs: (typeof sorted)[] = [];
  for (const entry of sorted) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && atMost(last.centred - entry.centred, JOINT_WITHIN)) run.push(entry);
    else runs.push([entry]);
  }
  return runs.map((run) =>
    [...run].sort((a, b) => (b.pileMean ?? -Infinity) - (a.pileMean ?? -Infinity) || a.order - b.order),
  );
}

/** Mean pile points per value, over the sorted cards of the level's deck. */
function pileMeans(cards: CardSort | undefined, level: Level): Map<string, number> {
  const out = new Map<string, number>();
  if (!cards) return out;
  const byValue = new Map<string, number[]>();
  for (const card of cards.deck) {
    if (level === 'basic' && card.basic !== true) continue;
    const pile = cards.piles[card.key];
    if (!pile) continue;
    byValue.set(card.value, [...(byValue.get(card.value) ?? []), PILE_POINTS[pile]]);
  }
  for (const [value, points] of byValue) {
    const average = mean(points);
    if (average !== null) out.set(value, average);
  }
  return out;
}

/**
 * Scores the values questionnaire, with the card sort when given. The level is advanced when an advanced-only item is
 * answered and `allowed` permits it. Advanced: a value needs three of its four items, or it is left out of the
 * ranking. Basic: every basic item is required. Ties within 0.25 share a place, ordered by pile mean, then circle
 * order.
 */
export function scoreValues(
  key: ValuesKey,
  answers: Answers,
  cards?: CardSort,
  allowed: Level = 'advanced',
): ValuesResult | ValuesIncomplete {
  const level = levelOf(key.items, answers, key.scale, allowed);
  const asked = itemsAt(key.items, level);
  const answered = answeredCount(key.items, answers, key.scale, level);
  const incomplete: ValuesIncomplete = { status: 'incomplete', level, answered, total: asked.length };
  const tallies = tally(
    key.values.map((value) => value.key),
    key.items,
    answers,
    key.scale,
    level,
    level === 'basic' ? (total) => total : THREE_QUARTERS,
  );
  if (level === 'basic' && tallies.some((entry) => entry.mean === null)) return incomplete;
  if (tallies.every((entry) => entry.mean === null)) return incomplete;

  const given = asked.flatMap((item) => {
    const value = answerOf(answers, item.key, key.scale);
    return value === undefined ? [] : [item.reverse ? key.scale.min + key.scale.max - value : value];
  });
  const personalMean = mean(given) ?? 0;
  const piles = pileMeans(cards, level);

  const base = key.values.map((value, order) => {
    const raw = tallies[order]?.mean ?? null;
    const centred = raw === null ? null : tidy(raw - personalMean);
    return { ...value, order, raw, centred, pileMean: piles.get(value.key) ?? null };
  });
  const runs = rankValues(base.flatMap((v) => (v.centred === null ? [] : [{ ...v, centred: v.centred }])));
  const ranking = runs.flat().map((entry) => entry.key);
  const values: ValueScore[] = base.map((value) => {
    const run = runs.find((members) => members.some((member) => member.key === value.key)) ?? [];
    return {
      key: value.key,
      group: value.group,
      raw: value.raw,
      centred: value.centred,
      display: value.centred === null ? null : round1(clamp(50 + 20 * value.centred, 0, 100)),
      place: value.centred === null ? null : ranking.indexOf(value.key) + 1,
      jointWith: run.filter((member) => member.key !== value.key).map((member) => member.key),
      pileMean: value.pileMean,
    };
  });
  const centredOf = new Map(values.flatMap((v) => (v.centred === null ? [] : [[v.key, v.centred] as const])));

  const groups = key.groups.map((group) => ({
    key: group,
    score: mean(values.filter((v) => v.group === group && v.centred !== null).map((v) => v.centred ?? 0)),
  }));
  const groupScore = new Map(groups.map((group) => [group.key, group.score]));
  const axes = key.axes.map((axis) => {
    const positive = groupScore.get(axis.positive);
    const negative = groupScore.get(axis.negative);
    return {
      key: axis.key,
      score:
        positive === null || positive === undefined || negative === null || negative === undefined
          ? null
          : tidy(positive - negative),
    };
  });

  const centredList = [...centredOf.values()];
  const flags: ValuesFlag[] = [];
  const range = Math.max(...centredList) - Math.min(...centredList);
  if (range < FLAT_RANGE - EPSILON || (standardDeviation(centredList) ?? 0) < FLAT_SD - EPSILON)
    flags.push('flat-profile');
  if (atLeast(personalMean, ALL_HIGH) || atMost(personalMean, ALL_LOW)) flags.push('all-high-or-low');
  if (level === 'advanced') {
    const counts = new Map<number, number>();
    for (const value of given) counts.set(value, (counts.get(value) ?? 0) + 1);
    if (Math.max(0, ...counts.values()) >= Math.ceil(STRAIGHT_LINE_SHARE * key.items.length))
      flags.push('straight-lining');
  }

  const count = TOP_COUNT[level];
  const top5 = new Set(ranking.slice(0, 5));
  const top3 = ranking.slice(0, 3);
  const bottom3 = ranking.length > 3 ? ranking.slice(-3) : [];
  const likertTop = new Set(ranking.slice(0, count));

  let cardsResult: CardsResult | null = null;
  const rankedValues: string[] = [];
  if (cards) {
    const deck = new Map(
      cards.deck.filter((card) => level === 'advanced' || card.basic === true).map((card) => [card.key, card]),
    );
    const ranked: RankedCard[] = cards.ranked.flatMap((cardKey) => {
      const card = deck.get(cardKey);
      if (!card) return [];
      const place = ranking.indexOf(card.value);
      return [
        {
          card: card.key,
          value: card.value,
          likertPlace: place === -1 ? null : place + 1,
          converges: likertTop.has(card.value),
          checkIn: bottom3.includes(card.value),
        },
      ];
    });
    const kept = ranked.slice(0, count);
    for (const card of kept) rankedValues.push(card.value);
    cardsResult = { ranked: kept, convergence: kept.filter((card) => card.converges).length };
  }

  const tensions: Tension[] = [];
  const settled: { top: string; bottom: string }[] = [];
  const cardTop = new Set(level === 'advanced' ? rankedValues : []);
  key.tensionPairs.forEach((pair) => {
    const a = centredOf.get(pair.a) ?? null;
    const b = centredOf.get(pair.b) ?? null;
    const byQuestionnaire =
      top5.has(pair.a) && top5.has(pair.b) && a !== null && b !== null && a > EPSILON && b > EPSILON;
    const byCards = cardTop.has(pair.a) && cardTop.has(pair.b);
    if (byQuestionnaire || byCards)
      tensions.push({
        ...pair,
        centredA: a,
        centredB: b,
        source: byQuestionnaire && byCards ? 'both' : byQuestionnaire ? 'questionnaire' : 'cards',
      });
    else if (top3.includes(pair.a) && bottom3.includes(pair.b)) settled.push({ top: pair.a, bottom: pair.b });
    else if (top3.includes(pair.b) && bottom3.includes(pair.a)) settled.push({ top: pair.b, bottom: pair.a });
  });
  const strength = { strong: 0, moderate: 1 };
  const sum = (t: Tension) => (t.centredA ?? 0) + (t.centredB ?? 0);
  // Array.prototype.sort is stable: equal pairs keep their listed order.
  tensions.sort((x, y) => strength[x.strength] - strength[y.strength] || sum(y) - sum(x));

  const topValues = [...new Set(rankedValues)];
  for (const value of ranking) {
    if (topValues.length >= count) break;
    if (!topValues.includes(value)) topValues.push(value);
  }

  return {
    status: 'scored',
    level,
    answered,
    total: asked.length,
    personalMean,
    values,
    ranking,
    groups,
    axes,
    flags,
    tensions: tensions.slice(0, 2),
    settled,
    cards: cardsResult,
    topValues: topValues.slice(0, count),
    bottomValues: [...bottom3].reverse(),
    basedOn: [
      cite('personal-mean', 'all', personalMean),
      ...values.flatMap((v) => (v.centred === null ? [] : [cite('value-centred', v.key, v.centred)])),
    ],
  };
}

// ── Lifestyle cards ─────────────────────────────────────────────────────────────────────────────────────────────────

/** A two-ended lifestyle card; each end may hint at a value. */
export interface LifestyleCard {
  readonly key: string;
  readonly left?: { readonly valueHint?: string };
  readonly right?: { readonly valueHint?: string };
}

/** The slider's ends: −3 (strongly left) to +3 (strongly right). */
export const SLIDER = { min: -3, max: 3 } as const;
/** At most this many stars count. */
export const MAX_STARS = 5;
/** The profile is partial with fewer than this share of the cards set (15 of 20). */
export const LIFESTYLE_MINIMUM_SHARE = 0.75;

/** One set card's reading. */
export interface LifestylePreference {
  readonly card: string;
  readonly position: number;
  /** `clear` at |position| ≥ 2, `lean` at 1, `flexible` at 0. */
  readonly strength: 'clear' | 'lean' | 'flexible';
  /** The end chosen, `null` when flexible. */
  readonly end: 'left' | 'right' | null;
  readonly starred: boolean;
  /** A clear preference whose end hints at one of the top three values. */
  readonly match: string | null;
  /** A clear preference whose end hints at one of the bottom three values. */
  readonly checkIn: string | null;
}

/** The lifestyle profile. */
export interface LifestyleProfile {
  /** Starred cards first in the order starred, then the other clear preferences, strongest first. */
  readonly profile: readonly LifestylePreference[];
  /** Cards set to the middle ("open either way on …"). */
  readonly flexible: readonly string[];
  readonly set: number;
  /** Fewer than three quarters of the cards set: shown with a note that it is partial. */
  readonly partial: boolean;
}

/**
 * The lifestyle profile from slider positions (a card left untouched is absent; "Both" is 0) and the stars. A
 * clear preference's chosen end is a match when its value hint is a top value and a check-in when a bottom value.
 */
export function lifestyleProfile(
  cards: readonly LifestyleCard[],
  positions: Readonly<Record<string, number | null | undefined>>,
  stars: readonly string[],
  topValues: readonly string[],
  bottomValues: readonly string[],
): LifestyleProfile {
  const starred = stars.slice(0, MAX_STARS);
  const top = topValues.slice(0, 3);
  const readings = cards.flatMap((card, order) => {
    const position = positions[card.key];
    if (typeof position !== 'number' || !Number.isInteger(position) || position < SLIDER.min || position > SLIDER.max)
      return [];
    const size = Math.abs(position);
    const strength: LifestylePreference['strength'] = size >= 2 ? 'clear' : size === 1 ? 'lean' : 'flexible';
    const end = position < 0 ? 'left' : position > 0 ? 'right' : null;
    const hint = end === null ? undefined : card[end]?.valueHint;
    const clear = strength === 'clear' && hint !== undefined;
    return [
      {
        order,
        reading: {
          card: card.key,
          position,
          strength,
          end,
          starred: starred.includes(card.key),
          match: clear && top.includes(hint) ? hint : null,
          checkIn: clear && bottomValues.includes(hint) ? hint : null,
        } satisfies LifestylePreference,
      },
    ];
  });
  const starredFirst = starred.flatMap((key) => readings.filter((r) => r.reading.card === key).map((r) => r.reading));
  const clear = readings
    .filter((r) => !r.reading.starred && r.reading.strength === 'clear')
    .sort((a, b) => Math.abs(b.reading.position) - Math.abs(a.reading.position) || a.order - b.order)
    .map((r) => r.reading);
  return {
    profile: [...starredFirst, ...clear],
    flexible: readings.filter((r) => r.reading.strength === 'flexible').map((r) => r.reading.card),
    set: readings.length,
    partial: readings.length < Math.ceil(LIFESTYLE_MINIMUM_SHARE * cards.length),
  };
}

// ── Meaning and calling ─────────────────────────────────────────────────────────────────────────────────────────────

/** The meaning and calling items as their scorer needs them: four dimensions, absolute means (not centred). */
export interface MeaningKey {
  readonly scale: Scale;
  readonly presence: string;
  readonly search: string;
  readonly callingPresence: string;
  readonly callingSearch: string;
  readonly items: readonly PlainItem[];
}

/** A writing band on the answer scale (not a norm): high ≥ 4.5, middle 3.0–4.49, low < 3.0. */
export type MeaningBand = 'high' | 'middle' | 'low';

/** The presence × search reading; none of them is a deficit. */
export type MeaningReading = 'anchored' | 'anchored-and-growing' | 'exploring' | 'present-focused' | 'in-between';

/** One meaning or calling dimension. */
export interface MeaningScore {
  readonly key: string;
  readonly score: number | null;
  readonly band: MeaningBand | null;
}

/** Meaning and calling, scored. */
export interface MeaningResult {
  readonly presence: MeaningScore;
  readonly search: MeaningScore;
  readonly callingPresence: MeaningScore;
  readonly callingSearch: MeaningScore;
  /** `null` when presence or search is missing. */
  readonly reading: MeaningReading | null;
  /** Work and life carry meaning differently: calling presence high and meaning presence low, or the reverse. */
  readonly workAndLifeDiffer: boolean;
}

/** The band of a meaning or calling mean. */
export function meaningBand(score: number): MeaningBand {
  if (atLeast(score, 4.5)) return 'high';
  return atLeast(score, 3) ? 'middle' : 'low';
}

/**
 * Meaning and calling (advanced): absolute means, a dimension needing three quarters of its items (3 of 4, both of
 * 2). The reading pairs presence with search; a middle band on either is "in-between".
 */
export function scoreMeaning(key: MeaningKey, answers: Answers): MeaningResult {
  const keys = [key.presence, key.search, key.callingPresence, key.callingSearch];
  const tallies = tally(keys, key.items, answers, key.scale, 'advanced', THREE_QUARTERS);
  const [presence, search, callingPresence, callingSearch] = keys.map((k, i) => {
    const score = tallies[i]?.mean ?? null;
    return { key: k, score, band: score === null ? null : meaningBand(score) };
  }) as [MeaningScore, MeaningScore, MeaningScore, MeaningScore];
  let reading: MeaningReading | null = null;
  if (presence.band && search.band) {
    if (presence.band === 'middle' || search.band === 'middle') reading = 'in-between';
    else if (presence.band === 'high') reading = search.band === 'high' ? 'anchored-and-growing' : 'anchored';
    else reading = search.band === 'high' ? 'exploring' : 'present-focused';
  }
  const workAndLifeDiffer =
    (callingPresence.band === 'high' && presence.band === 'low') ||
    (callingPresence.band === 'low' && presence.band === 'high');
  return { presence, search, callingPresence, callingSearch, reading, workAndLifeDiffer };
}

// ── The unlived life ────────────────────────────────────────────────────────────────────────────────────────────────

/** A life domain's two ratings, 0–10: how much is in life now, and how much the person would love there to be. */
export interface DomainRating {
  readonly now?: number | null;
  readonly love?: number | null;
}

/** One rated domain's gap. */
export interface DomainGap {
  readonly domain: string;
  readonly now: number;
  readonly love: number;
  /** `love − now`, −10 to +10. */
  readonly gap: number;
  /** Top values this domain touches, when it is an invitation. */
  readonly values: readonly string[];
}

/** The unlived life's reading: open doors, never losses. */
export interface UnlivedLifeResult {
  /** Up to three domains with a gap of 3 or more and love of 6 or more, by gap, then love, then domain order. */
  readonly invitations: readonly DomainGap[];
  /** Up to two domains with now of 7 or more and a gap of 1 or less (not one with room to make), fullest first. */
  readonly brightSpots: readonly DomainGap[];
  /** Domains with a gap of −3 or less: the person wants less of them ("room to make"). */
  readonly roomToMake: readonly DomainGap[];
  /** No domain has a gap of 3: the life lived and the life loved are close. */
  readonly close: boolean;
}

/** A rating of 0–10, or `undefined`. */
function rating(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10 ? value : undefined;
}

/**
 * The unlived life's invitations and bright spots from the domain ratings (advanced, opt-in). A domain counts only
 * with both ratings. `links` says which values each domain touches; an invitation lists those among `topValues`.
 */
export function unlivedLife(
  domains: readonly string[],
  ratings: Readonly<Record<string, DomainRating | undefined>>,
  topValues: readonly string[] = [],
  links: Readonly<Record<string, readonly string[]>> = {},
): UnlivedLifeResult {
  const gaps = domains.flatMap((domain, order) => {
    const now = rating(ratings[domain]?.now);
    const love = rating(ratings[domain]?.love);
    if (now === undefined || love === undefined) return [];
    const values = (links[domain] ?? []).filter((value) => topValues.includes(value));
    return [{ order, gap: { domain, now, love, gap: love - now, values } satisfies DomainGap }];
  });
  const invitations = gaps
    .filter(({ gap }) => gap.gap >= 3 && gap.love >= 6)
    .sort((a, b) => b.gap.gap - a.gap.gap || b.gap.love - a.gap.love || a.order - b.order)
    .slice(0, 3)
    .map(({ gap }) => gap);
  const brightSpots = gaps
    .filter(({ gap }) => gap.now >= 7 && gap.gap <= 1 && gap.gap > -3)
    .sort((a, b) => b.gap.now - a.gap.now || a.order - b.order)
    .slice(0, 2)
    .map(({ gap }) => ({ ...gap, values: [] }));
  const roomToMake = gaps
    .filter(({ gap }) => gap.gap <= -3)
    .sort((a, b) => a.gap.gap - b.gap.gap || a.order - b.order)
    .map(({ gap }) => ({ ...gap, values: [] }));
  return { invitations, brightSpots, roomToMake, close: !gaps.some(({ gap }) => gap.gap >= 3) };
}
