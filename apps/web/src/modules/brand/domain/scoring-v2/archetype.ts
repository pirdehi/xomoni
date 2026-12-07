// The archetype test's scoring (#618): the twelve archetypes on 0–100, primary and secondary (basic: runner-up) with
// their tie rules and confidence, the scenario votes (basic) and the forced choice (advanced), the four drives, and
// the advanced reflection: the shadow archetype (a strength under pressure), the most-rejected archetype and the
// golden shadow (a quality admired but not claimed). Pure.
//
// Everything is an invitation, never a deficit: a trap is read next to its gift. The reflection is scored only when
// the person opted in through its gate; declining leaves the rest of the result complete.
import {
  type Answers,
  type Level,
  type PlainItem,
  type Scale,
  TWO_THIRDS,
  answerOf,
  answeredCount,
  itemsAt,
  levelOf,
  tally,
} from './likert';
import { type Evidence, EPSILON, atLeast, atMost, cite, mean, orderByScore, tidy, toHundred } from './math';

/** A drive and the archetypes it holds; `opposite` names the drive it pulls against. */
export interface Drive {
  readonly key: string;
  readonly archetypes: readonly string[];
  readonly opposite: string;
}

/** The archetype inventory as its scorer needs it. Items' `dimension` is their archetype. */
export interface ArchetypeKey {
  readonly scale: Scale;
  /** The archetypes in the dimension order that breaks ties last. */
  readonly archetypes: readonly string[];
  readonly drives: readonly Drive[];
  readonly items: readonly PlainItem[];
}

/** One forced-choice block's answer: the archetypes of the statements picked most and least like the person. */
export interface ForcedChoice {
  readonly most: string;
  readonly least: string;
}

/** The advanced reflection's answers, given only when the person opted in. */
export interface ShadowAnswers {
  /** "When I am stretched…": per archetype, 1 (Never) to 5 (Almost always). */
  readonly traps: Readonly<Record<string, number | null | undefined>>;
  /** "I admire this in others but would never claim it": per archetype, 1 (Strongly disagree) to 5. */
  readonly admiration: Readonly<Record<string, number | null | undefined>>;
}

/** Everything beside the Likert answers: the scenario picks (basic), the forced choice and the reflection (advanced). */
export interface ArchetypeExtras {
  /** The archetype of each scenario option picked. */
  readonly scenarios?: readonly string[];
  readonly forcedChoice?: readonly ForcedChoice[];
  /** Present only when the person opted in through the reflection's gate. */
  readonly shadow?: ShadowAnswers;
}

/** The scale the reflection uses. */
export const SHADOW_SCALE: Scale = { min: 1, max: 5 };
/** A trap counts at "Often" or more; admiration at "Agree" or more. */
export const OFTEN = 4;
/** A trap at "Sometimes" is a light pattern when nothing reaches Often. */
export const SOMETIMES = 3;
/** A golden shadow's gift is at most this. */
export const GOLDEN_GIFT_MAX = 50;
/** A shadow archetype with a gift at or under this is framed as unfamiliar. */
export const LOW_GIFT = 34;
/** Basic: a close call when the runner-up is within one 3-item step (8.33). */
export const BASIC_CLOSE = 8.34;
/** Advanced: close under two 6-item steps (8.33); clear at three steps (12.5) with a forced-choice net of +1. */
export const ADVANCED_CLOSE = 8.33;
/** See `ADVANCED_CLOSE`. */
export const ADVANCED_CLEAR = 12.5;
/** Advanced: a third archetype is mentioned when within one step (4.17) of the secondary. */
export const THIRD_WITHIN = 4.17;
/** The most-rejected archetype needs at least this many "least like me" picks. */
export const REJECTED_MIN = 2;

/** One archetype's score; `null` ("not enough answers") under two of three items (basic) or four of six. */
export interface ArchetypeScore {
  readonly key: string;
  readonly score: number | null;
  /** Basic: scenario votes; advanced: forced-choice net (most − least). */
  readonly tieBreak: number;
}

/** The primary and its partner (basic: runner-up; advanced: secondary). */
export interface ArchetypeLead {
  readonly primary: string;
  readonly second: string | null;
  /** Primary − second. */
  readonly gap: number | null;
  /** Basic: `close` within one step, else `snapshot`. Advanced: `clear`, `moderate` or `close` (present as a blend). */
  readonly confidence: 'snapshot' | 'close' | 'moderate' | 'clear';
  /** Whether primary and second share a drive (focus) or not (range). */
  readonly sameDrive: boolean | null;
  /** Advanced: a third within 4.17 of the second. */
  readonly third: string | null;
}

/** The basic scenario note: how many picks landed on the top two. */
export interface ScenarioNote {
  readonly onTopTwo: number;
  /** 3–4: the picks agreed; 1–2: they pointed elsewhere too; 0: they went elsewhere. */
  readonly agreement: 'agreed' | 'partly' | 'elsewhere';
  /** The archetype other than the top two with the most votes, ties in dimension order. */
  readonly elsewhere: string | null;
}

/** One drive's score, the mean of its archetypes' scores. */
export interface DriveScore {
  readonly key: string;
  readonly score: number | null;
}

/** The shadow archetype: the highest trap − gift among traps at Often or more. */
export interface ShadowArchetype {
  readonly archetype: string;
  /** The answer, 1–5. */
  readonly trapAnswer: number;
  /** The trap on 0–100. */
  readonly trap: number;
  readonly gift: number;
  /** A gift at or under 34: a pattern that shows under pressure though it isn't an everyday strength. */
  readonly lowGift: boolean;
}

/** The reflection's results. */
export interface ReflectionResult {
  /** `null` when no trap reaches Often. */
  readonly shadow: ShadowArchetype | null;
  /** With no shadow: the trap at Sometimes to mention lightly, if any. */
  readonly lightPattern: string | null;
  /** The primary's own trap answer, always shown in its section; `null` when skipped. */
  readonly primaryTrap: number | null;
  /** The highest admiration − gift among admiration at Agree or more and a gift of 50 or less. */
  readonly goldenShadow: { readonly archetype: string; readonly admiration: number; readonly gift: number } | null;
  readonly basedOn: readonly Evidence[];
}

/** The archetype test, scored. */
export interface ArchetypeResult {
  readonly status: 'scored';
  readonly level: Level;
  readonly answered: number;
  readonly total: number;
  /** In dimension order. */
  readonly scores: readonly ArchetypeScore[];
  /** Scored archetypes from highest to lowest, by the level's tie rule. */
  readonly ranking: readonly string[];
  readonly lead: ArchetypeLead;
  /** Basic only, when scenarios were picked. */
  readonly scenarios: ScenarioNote | null;
  /** Advanced: the Likert primary's net is 0 or less: when forced, the person picked this one most. */
  readonly forcedPick: string | null;
  /** Advanced: the highest "least" count of two or more; ties to the lower net, lower score, dimension order. */
  readonly mostRejected: { readonly archetype: string; readonly count: number } | null;
  readonly drives: readonly DriveScore[];
  /** The highest drive, ties in drive order. */
  readonly topDrive: string | null;
  /** The lowest drive ("the motivation your brand leans on least"), ties in drive order; `null` with one drive. */
  readonly lowestDrive: string | null;
  /** Primary and second sit in opposite drives: a tension to name as a possible strength. */
  readonly oppositeDrives: boolean;
  /** Advanced and opted in only. */
  readonly reflection: ReflectionResult | null;
  readonly basedOn: readonly Evidence[];
}

/** Not scorable: no archetype has enough answers. */
export interface ArchetypeIncomplete {
  readonly status: 'incomplete';
  readonly level: Level;
  readonly answered: number;
  readonly total: number;
}

/** A 1–5 reflection answer, or `undefined`. */
function reflectionAnswer(
  answers: Readonly<Record<string, number | null | undefined>>,
  key: string,
): number | undefined {
  return answerOf(answers, key, SHADOW_SCALE);
}

/** The reflection's results from the traps and admiration, against each archetype's gift (its score). */
function readReflection(
  order: readonly string[],
  gifts: ReadonlyMap<string, number>,
  shadow: ShadowAnswers,
  primary: string,
): ReflectionResult {
  const rows = order.flatMap((archetype, index) => {
    const gift = gifts.get(archetype);
    return gift === undefined ? [] : [{ archetype, index, gift }];
  });
  const traps = rows.flatMap((row) => {
    const answer = reflectionAnswer(shadow.traps, row.archetype);
    return answer === undefined ? [] : [{ ...row, answer, trap: toHundred(answer, 1, 5) }];
  });
  const byTrap = (list: typeof traps) =>
    [...list].sort(
      (a, b) => b.trap - b.gift - (a.trap - a.gift) || b.answer - a.answer || a.gift - b.gift || a.index - b.index,
    )[0];
  const top = byTrap(traps.filter((t) => t.answer >= OFTEN));
  const light = top ? undefined : byTrap(traps.filter((t) => t.answer === SOMETIMES));
  const admired = rows
    .flatMap((row) => {
      const answer = reflectionAnswer(shadow.admiration, row.archetype);
      return answer !== undefined && answer >= OFTEN && atMost(row.gift, GOLDEN_GIFT_MAX)
        ? [{ ...row, admiration: toHundred(answer, 1, 5) }]
        : [];
    })
    .sort(
      (a, b) =>
        b.admiration - b.gift - (a.admiration - a.gift) ||
        b.admiration - a.admiration ||
        a.gift - b.gift ||
        a.index - b.index,
    )[0];
  return {
    shadow: top
      ? {
          archetype: top.archetype,
          trapAnswer: top.answer,
          trap: top.trap,
          gift: top.gift,
          lowGift: atMost(top.gift, LOW_GIFT),
        }
      : null,
    lightPattern: light?.archetype ?? null,
    primaryTrap: reflectionAnswer(shadow.traps, primary) ?? null,
    goldenShadow: admired ? { archetype: admired.archetype, admiration: admired.admiration, gift: admired.gift } : null,
    basedOn: [
      ...traps.map((t) => cite('trap', t.archetype, t.trap)),
      ...(admired ? [cite('admiration', admired.archetype, admired.admiration)] : []),
    ],
  };
}

/**
 * Scores the archetype test. The level is advanced when an advanced-only item is answered and `allowed` permits it.
 * An archetype needs two thirds of its items (2 of 3 basic, 4 of 6 advanced). Ties: basic by scenario votes, advanced
 * by forced-choice net, then dimension order. The reflection is scored on advanced only, and only when given.
 */
export function scoreArchetypes(
  key: ArchetypeKey,
  answers: Answers,
  extras: ArchetypeExtras = {},
  allowed: Level = 'advanced',
): ArchetypeResult | ArchetypeIncomplete {
  const level = levelOf(key.items, answers, key.scale, allowed);
  const answered = answeredCount(key.items, answers, key.scale, level);
  const total = itemsAt(key.items, level).length;
  const tallies = tally(key.archetypes, key.items, answers, key.scale, level, TWO_THIRDS);
  if (tallies.every((entry) => entry.mean === null)) return { status: 'incomplete', level, answered, total };

  const known = new Set(key.archetypes);
  const votes = new Map<string, number>();
  for (const pick of extras.scenarios ?? []) if (known.has(pick)) votes.set(pick, (votes.get(pick) ?? 0) + 1);
  const net = new Map<string, number>();
  const least = new Map<string, number>();
  const choices = level === 'advanced' ? (extras.forcedChoice ?? []) : [];
  for (const { most, least: rejected } of choices) {
    if (most === rejected || !known.has(most) || !known.has(rejected)) continue;
    net.set(most, (net.get(most) ?? 0) + 1);
    net.set(rejected, (net.get(rejected) ?? 0) - 1);
    least.set(rejected, (least.get(rejected) ?? 0) + 1);
  }
  const tieBreak = (archetype: string) => (level === 'basic' ? (votes.get(archetype) ?? 0) : (net.get(archetype) ?? 0));

  const scores: ArchetypeScore[] = key.archetypes.map((archetype, i) => {
    const raw = tallies[i]?.mean ?? null;
    return {
      key: archetype,
      score: raw === null ? null : toHundred(raw, key.scale.min, key.scale.max),
      tieBreak: tieBreak(archetype),
    };
  });
  const gifts = new Map(scores.flatMap((s) => (s.score === null ? [] : [[s.key, s.score] as const])));
  const ranked = scores
    .map((s, index) => ({ ...s, index }))
    .filter((s): s is typeof s & { score: number } => s.score !== null)
    .sort((a, b) =>
      Math.abs(a.score - b.score) < EPSILON ? b.tieBreak - a.tieBreak || a.index - b.index : b.score - a.score,
    );
  const ranking = ranked.map((s) => s.key);
  const [first, second, third] = ranked;
  const primary = first?.key ?? '';
  const gap = first && second ? tidy(first.score - second.score) : null;
  const driveOf = (archetype: string) => key.drives.find((drive) => drive.archetypes.includes(archetype));

  let confidence: ArchetypeLead['confidence'];
  if (level === 'basic') confidence = gap !== null && gap < BASIC_CLOSE ? 'close' : 'snapshot';
  else if (gap === null || gap < ADVANCED_CLOSE) confidence = 'close';
  else if (atLeast(gap, ADVANCED_CLEAR) && (net.get(primary) ?? 0) >= 1) confidence = 'clear';
  else confidence = 'moderate';

  const lead: ArchetypeLead = {
    primary,
    second: second?.key ?? null,
    gap,
    confidence,
    sameDrive: second ? driveOf(primary)?.key === driveOf(second.key)?.key : null,
    third:
      level === 'advanced' && second && third && atMost(second.score - third.score, THIRD_WITHIN) ? third.key : null,
  };

  let scenarios: ScenarioNote | null = null;
  if (level === 'basic' && (extras.scenarios?.length ?? 0) > 0) {
    const topTwo = new Set([primary, second?.key]);
    const onTopTwo = (extras.scenarios ?? []).filter((pick) => topTwo.has(pick)).length;
    const others = key.archetypes.filter((a) => !topTwo.has(a) && (votes.get(a) ?? 0) > 0);
    scenarios = {
      onTopTwo,
      agreement: onTopTwo >= 3 ? 'agreed' : onTopTwo >= 1 ? 'partly' : 'elsewhere',
      elsewhere: orderByScore(others.map((a) => ({ key: a, score: votes.get(a) ?? 0 })))[0] ?? null,
    };
  }

  let forcedPick: string | null = null;
  let mostRejected: ArchetypeResult['mostRejected'] = null;
  if (level === 'advanced' && choices.length > 0) {
    if ((net.get(primary) ?? 0) <= 0)
      forcedPick = orderByScore(key.archetypes.map((a) => ({ key: a, score: net.get(a) ?? 0 })))[0] ?? null;
    const rejected = key.archetypes
      .map((archetype, index) => ({
        archetype,
        index,
        count: least.get(archetype) ?? 0,
        net: net.get(archetype) ?? 0,
        score: gifts.get(archetype) ?? Infinity,
      }))
      .filter((r) => r.count >= REJECTED_MIN)
      .sort((a, b) => b.count - a.count || a.net - b.net || a.score - b.score || a.index - b.index)[0];
    mostRejected = rejected ? { archetype: rejected.archetype, count: rejected.count } : null;
  }

  const drives = key.drives.map((drive) => ({
    key: drive.key,
    score: mean(drive.archetypes.flatMap((a) => (gifts.has(a) ? [gifts.get(a) ?? 0] : []))),
  }));
  const scoredDrives = drives.flatMap((d) => (d.score === null ? [] : [{ key: d.key, score: d.score }]));
  const driveOrder = orderByScore(scoredDrives);
  // Array.prototype.sort is stable: of equal drives, the one listed first is named.
  const lowest = [...scoredDrives].sort((a, b) => a.score - b.score)[0];
  const primaryDrive = driveOf(primary);
  const secondDrive = second ? driveOf(second.key) : undefined;

  return {
    status: 'scored',
    level,
    answered,
    total,
    scores,
    ranking,
    lead,
    scenarios,
    forcedPick,
    mostRejected,
    drives,
    topDrive: driveOrder[0] ?? null,
    lowestDrive: driveOrder.length > 1 ? (lowest?.key ?? null) : null,
    oppositeDrives:
      primaryDrive !== undefined && secondDrive !== undefined && primaryDrive.opposite === secondDrive.key,
    reflection:
      level === 'advanced' && extras.shadow ? readReflection(key.archetypes, gifts, extras.shadow, primary) : null,
    basedOn: ranked.map((s) => cite('archetype', s.key, s.score)),
  };
}
