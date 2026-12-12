// When the raters' view of the brand perception test is shown (#621, founder's rule of 2026-12-08, ADR-0062): only
// once the person has closed the round, and only with at least three answers (or the test's own `showAfter`, never
// fewer than three). A view that grew answer by answer could be compared with an earlier one to isolate one rater's
// answer (ADR-0061's known limit, "differencing"); a closed round never takes another answer, so there is one view.
// The round and its pooled view come from #619's tables (`brand_rater_results`, #637, ADR-0066), read here with zod
// and turned into what the perception scorer reads; then the rule. Pure.
import { z } from 'zod';
import { RATER_MINIMUM } from './instrument-v2';
import type { PooledRaters, RatersResult } from './scoring-v2/perception';

/** One question of a closed round's pooled view, as `brand_rater_aggregate` gives it: counts and means only. */
export type RaterPoolQuestion =
  | {
      readonly key: string;
      readonly kind: 'choice';
      readonly answered: number;
      /** The options chosen by three or more; the rest are `pooled`, with no option named. */
      readonly options: readonly { readonly key: string; readonly count: number }[];
      readonly pooled: number;
    }
  | { readonly key: string; readonly kind: 'scale'; readonly answered: number; readonly mean?: number }
  | {
      readonly key: string;
      readonly kind: 'pick';
      readonly answered: number;
      readonly options: readonly { readonly key: string; readonly count: number }[];
    }
  | {
      readonly key: string;
      readonly kind: 'rate';
      readonly items: readonly {
        readonly key: string;
        readonly rated: number;
        readonly unknown: number;
        readonly mean?: number;
        readonly lowest?: number;
        readonly highest?: number;
        readonly groups?: readonly { readonly group: string; readonly rated: number; readonly mean: number }[];
      }[];
    }
  | { readonly key: string; readonly kind: 'text'; readonly comments: readonly string[] };

/** A closed round's pooled view with at least three answers: never which link, when, or who. */
export interface RaterPool {
  /** How many raters answered. */
  readonly responses: number;
  /** The form's relationship question (its `group` choice), or `null`. */
  readonly groupKey: string | null;
  /** That question's options with three raters or more. */
  readonly groups: readonly string[];
  readonly questions: readonly RaterPoolQuestion[];
}

/** The raters' round as the person's results read it: none started, open (answers still coming), or closed. */
export interface RaterRound {
  readonly status: 'none' | 'open' | 'closed';
  /** How many raters answered. A count is all the person sees while the round is open. */
  readonly answered: number;
  /** The pooled view, given only by a closed round with at least three answers. */
  readonly pool?: RaterPool;
}

const count = z.number().int().min(0);
const keyed = z.array(z.object({ key: z.string(), count }));
const questionSchema = z.discriminatedUnion('kind', [
  z.object({ key: z.string(), kind: z.literal('choice'), answered: count, options: keyed, pooled: count }),
  z.object({ key: z.string(), kind: z.literal('scale'), answered: count, mean: z.number().optional() }),
  z.object({ key: z.string(), kind: z.literal('pick'), answered: count, options: keyed }),
  z.object({
    key: z.string(),
    kind: z.literal('rate'),
    items: z.array(
      z.object({
        key: z.string(),
        rated: count,
        unknown: count,
        mean: z.number().optional(),
        lowest: z.number().optional(),
        highest: z.number().optional(),
        groups: z.array(z.object({ group: z.string(), rated: count, mean: z.number() })).optional(),
      }),
    ),
  }),
  z.object({ key: z.string(), kind: z.literal('text'), comments: z.array(z.string()) }),
]);

const resultsSchema = z.union([
  z.object({
    round: z.literal('closed'),
    released: z.literal(true),
    responses: count,
    group_key: z.string().nullable().optional(),
    groups: z.array(z.string()),
    questions: z.array(questionSchema),
  }),
  z.object({ round: z.enum(['none', 'open', 'closed']), released: z.literal(false), responses: count }),
]);

/**
 * The round `brand_rater_results` described, read with zod: its state, how many answered and, for a closed round
 * with three answers or more, its pooled view. Null when it isn't one of those.
 */
export function parseRaterResults(value: unknown): RaterRound | null {
  const read = resultsSchema.safeParse(value);
  if (!read.success) return null;
  const r = read.data;
  if (!r.released) return { status: r.round, answered: r.responses };
  return {
    status: 'closed',
    answered: r.responses,
    pool: { responses: r.responses, groupKey: r.group_key ?? null, groups: r.groups, questions: r.questions },
  };
}

/**
 * A pooled view as the perception scorer reads it: the relationship groups from the form's `group` choice (three or
 * more each), how well raters know the work from its first scale, the words from its first pick, and every rated
 * item by its key. The rater form's word and item keys are the test's own, so the scorer finds them; any other is
 * left out there.
 */
export function pooledRaters(pool: RaterPool): PooledRaters {
  const group = pool.questions.find((q) => q.kind === 'choice' && q.key === pool.groupKey);
  const scale = pool.questions.find((q) => q.kind === 'scale');
  const pick = pool.questions.find((q) => q.kind === 'pick');
  const ratings: Record<string, PooledRaters['ratings'][string]> = {};
  for (const q of pool.questions)
    if (q.kind === 'rate')
      for (const item of q.items)
        ratings[item.key] = {
          rated: item.rated,
          ...(item.mean !== undefined ? { mean: item.mean } : {}),
          ...(item.lowest !== undefined ? { lowest: item.lowest } : {}),
          ...(item.highest !== undefined ? { highest: item.highest } : {}),
          groups: (item.groups ?? []).map((g) => ({ relationship: g.group, mean: g.mean })),
        };
  return {
    raters: pool.responses,
    groups:
      group?.kind === 'choice'
        ? group.options
            .filter((o) => pool.groups.includes(o.key))
            .map((o) => ({ relationship: o.key, raters: o.count }))
        : [],
    words: pick?.kind === 'pick' ? Object.fromEntries(pick.options.map((o) => [o.key, o.count])) : {},
    ratings,
    meanAcquaintance: scale?.kind === 'scale' ? (scale.mean ?? null) : null,
  };
}

/** Why the raters' view isn't shown yet. */
export type RatersHeld = 'no-round' | 'open' | 'too-few';

/** The raters' view to show, or why it is held, with the count and the minimum. */
export type RatersRelease =
  | { readonly shown: false; readonly reason: RatersHeld; readonly answered: number; readonly needed: number }
  | { readonly shown: true; readonly result: Extract<RatersResult, { released: true }> };

/**
 * Whether the raters' view is shown: a closed round with at least `max(3, showAfter)` answers and a pooled view, which
 * `read` scores against the person's own (`ratersFromPool`). Anything else is held, with only the count: an open
 * round never shows a result, however many answered.
 */
export function releaseRaters(
  round: RaterRound,
  showAfter: number | undefined,
  read: (pooled: PooledRaters) => RatersResult,
): RatersRelease {
  const needed = Math.max(RATER_MINIMUM, showAfter ?? RATER_MINIMUM);
  const answered = Math.max(0, Math.floor(round.answered));
  if (round.status === 'none') return { shown: false, reason: 'no-round', answered, needed };
  if (round.status === 'open') return { shown: false, reason: 'open', answered, needed };
  if (answered < needed || !round.pool || round.pool.responses < needed)
    return { shown: false, reason: 'too-few', answered, needed };
  const result = read(pooledRaters(round.pool));
  if (!result.released || result.raters < needed) return { shown: false, reason: 'too-few', answered, needed };
  return { shown: true, result };
}
