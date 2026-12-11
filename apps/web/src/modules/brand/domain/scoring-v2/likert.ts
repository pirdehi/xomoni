// The plain inputs every tests v2 scorer takes (#618), and the Likert tally they share. They are deliberately not the
// instrument contract (#616): a scorer gets item metadata (dimension, reverse, basic) and answers by item key, so a
// thin adapter can feed it from any version of the contract, and the scoring key itself can stay on the server.
import { mean } from './math';

/** The two levels of every v2 test: basic (free) is the first part of advanced (paid). */
export type Level = 'basic' | 'advanced';

/** Answers by item key. A missing key, `null`, or a value that isn't a number on the item's scale is unanswered. */
export type Answers = Readonly<Record<string, number | null | undefined>>;

/** A rating scale's lowest and highest answer, both whole numbers. */
export interface Scale {
  readonly min: number;
  readonly max: number;
}

/** One Likert item as a scorer needs it: what it measures, whether it is reverse-keyed, and whether basic asks it. */
export interface PlainItem {
  readonly key: string;
  /** The dimension (facet, value, strength, interest type, archetype …) the item counts towards. */
  readonly dimension: string;
  readonly reverse?: boolean;
  readonly basic?: boolean;
}

/** One dimension's tally: its mean answer on the scale after reverse keys, and how many of its items count. */
export interface Tally {
  readonly key: string;
  /** The mean counted answer on the item scale, or `null` when fewer than `needed` items are answered. */
  readonly mean: number | null;
  readonly answered: number;
  /** The items of this dimension at this level. */
  readonly total: number;
  /** How many answered items the dimension needs to be scored. */
  readonly needed: number;
}

/** A dimension's minimum of answered items, given how many it has at the level taken. */
export type Minimum = (total: number) => number;

/** Three quarters of the items, rounded up (4 → 3, 2 → 2, 1 → 1): personality facets, values, meaning, strengths. */
export const THREE_QUARTERS: Minimum = (total) => Math.ceil(0.75 * total);

/** Two thirds of the items, rounded up (6 → 4, 3 → 2): the archetypes. */
export const TWO_THIRDS: Minimum = (total) => Math.ceil((2 * total) / 3);

/**
 * The answer to `key` if it is a whole number on `scale`, else `undefined`. Anything else (a skip, `null`, text, a
 * fraction, a value off the scale) counts as unanswered: the database's checks refuse such answers, so here they
 * can only mean "not answered", never a score.
 */
export function answerOf(answers: Answers, key: string, scale: Scale): number | undefined {
  if (!Object.hasOwn(answers, key)) return undefined;
  const value = answers[key];
  if (typeof value !== 'number' || !Number.isInteger(value)) return undefined;
  return value >= scale.min && value <= scale.max ? value : undefined;
}

/** An answer as it counts: `v`, or `min + max − v` for a reverse-keyed item. */
export function counted(value: number, reverse: boolean | undefined, scale: Scale): number {
  return reverse ? scale.min + scale.max - value : value;
}

/** The items a level asks: basic asks only the items marked `basic`; advanced asks them all. */
export function itemsAt<T extends PlainItem>(items: readonly T[], level: Level): T[] {
  return level === 'basic' ? items.filter((item) => item.basic === true) : [...items];
}

/**
 * The level the answers are on: advanced when `allowed` permits it and at least one advanced-only item is answered,
 * else basic. A person scored at basic is scored on the basic items only, so an advanced test started but not
 * finished never mixes into a basic result; `allowed` is the caller's cap (a level not paid for, or a basic preview).
 */
export function levelOf(items: readonly PlainItem[], answers: Answers, scale: Scale, allowed: Level): Level {
  if (allowed === 'basic') return 'basic';
  const advancedOnly = items.filter((item) => item.basic !== true);
  return advancedOnly.some((item) => answerOf(answers, item.key, scale) !== undefined) ? 'advanced' : 'basic';
}

/** Each dimension's tally at `level`, in the order of `dimensions`. */
export function tally(
  dimensions: readonly string[],
  items: readonly PlainItem[],
  answers: Answers,
  scale: Scale,
  level: Level,
  minimum: Minimum,
): Tally[] {
  const asked = itemsAt(items, level);
  return dimensions.map((key) => {
    const own = asked.filter((item) => item.dimension === key);
    const values: number[] = [];
    for (const item of own) {
      const value = answerOf(answers, item.key, scale);
      if (value !== undefined) values.push(counted(value, item.reverse, scale));
    }
    const needed = Math.max(1, minimum(own.length));
    return {
      key,
      mean: own.length > 0 && values.length >= needed ? mean(values) : null,
      answered: values.length,
      total: own.length,
      needed,
    };
  });
}

/** How many of `items` at `level` are answered on `scale`. */
export function answeredCount(items: readonly PlainItem[], answers: Answers, scale: Scale, level: Level): number {
  return itemsAt(items, level).filter((item) => answerOf(answers, item.key, scale) !== undefined).length;
}
