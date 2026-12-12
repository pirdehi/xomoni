// Tests v2's results (#621, ADR-0062): the thin adapter #618 left room for, from a v2 test as the database keeps it
// (its scoring key, norms and report key included) and a person's stored answers to the scorers' plain inputs, and
// back as one typed result per test at the level the take finished. It picks each scorer's parts by kind and by the
// dimensions they measure, reads only answers of the right shape (anything else is unanswered, as the scorers say),
// opens a gated section's answers only when the person opted in, and never reads a written answer kept private
// (#617: a private answer stays out of the reports and the brand AI's input). Percentiles come from the test's norms
// for the person's group when they gave one, else everyone's. Pure: the take and the test are read by the caller.
import type { AnswersV2, JsonValue } from '../domain/answers-v2';
import { type InstrumentV2, type SimplePart, isTestKey } from '../domain/instrument-v2';
import { releaseRaters } from '../domain/raters-release';
import { INTEREST_LETTERS, linksOf } from '../domain/report-key-v2';
import type {
  ArchetypeOutcome,
  PerceptionOutcome,
  PersonalityOutcome,
  ResultInputV2,
  ScoreOptionsV2,
  SharedWords,
  StrengthsOutcome,
  TestOutcome,
  TestResultV2,
  ValuesOutcome,
} from '../domain/results-v2';
import { type ArchetypeExtras, type ForcedChoice, scoreArchetypes } from '../domain/scoring-v2/archetype';
import { matchCareers } from '../domain/scoring-v2/careers';
import type { Answers, PlainItem, Scale } from '../domain/scoring-v2/likert';
import type { NormTable } from '../domain/scoring-v2/norms';
import {
  type AttributeType,
  type PerceptionKey,
  type SelfView,
  brandEquity,
  ratersFromPool,
  selfView,
} from '../domain/scoring-v2/perception';
import { type PersonalityNorms, scorePersonality } from '../domain/scoring-v2/personality';
import { scoreInterests, scoreStrengths } from '../domain/scoring-v2/strengths';
import {
  type CardSort,
  type LifestyleProfile,
  type Pile,
  type UnlivedLifeResult,
  lifestyleProfile,
  scoreMeaning,
  scoreValues,
  unlivedLife,
} from '../domain/scoring-v2/values';

// ── Reading the test and the answers ──────────────────────────────────────────────────────────────
type LikertPart = Extract<SimplePart, { kind: 'likert' }>;
type GatedPart = Extract<InstrumentV2['parts'][number], { kind: 'gated' }>;

/** The parts a person answers, top level first then each gated section's, with the section they sit in. */
function simpleParts(test: InstrumentV2): { part: SimplePart; gated: GatedPart | null }[] {
  const out: { part: SimplePart; gated: GatedPart | null }[] = [];
  for (const p of test.parts) {
    if (p.kind === 'rater-form') continue;
    if (p.kind === 'gated') for (const inner of p.parts) out.push({ part: inner, gated: p });
    else out.push({ part: p, gated: null });
  }
  return out;
}

/** Whether a gated section was opened: the person opted in (its opt-in's `optIn: true`). */
function optedIn(gated: GatedPart, answers: AnswersV2): boolean {
  const value = answers[gated.key];
  return isRecord(value) && value.optIn === true;
}

/** The parts the person's answers may be read from: every top-level part, and a gated one only when opted in. */
function readableParts(test: InstrumentV2, answers: AnswersV2): SimplePart[] {
  return simpleParts(test)
    .filter(({ gated }) => gated === null || optedIn(gated, answers))
    .map(({ part }) => part);
}

/** Whether `value` is a JSON object. */
function isRecord(value: JsonValue | undefined): value is { readonly [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The answers that are numbers, by key: what a Likert scorer reads (anything else is unanswered). */
function numbers(answers: AnswersV2): Answers {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(answers)) if (typeof v === 'number') out[k] = v;
  return out;
}

/** A Likert part's items that score a dimension, as the scorers take them. */
function plainItems(part: LikertPart): PlainItem[] {
  return part.items.flatMap((item) =>
    item.dimension === undefined
      ? []
      : [{ key: item.key, dimension: item.dimension, reverse: item.reverse, basic: item.level === 'basic' }],
  );
}

/** The Likert parts scored by `mode`, top level or opened. */
function likertParts(parts: readonly SimplePart[], mode?: LikertPart['score']): LikertPart[] {
  return parts.filter((p): p is LikertPart => p.kind === 'likert' && (mode === undefined || p.score === mode));
}

/** The dimensions a part's items measure, in the test's own order. */
function measured(test: InstrumentV2, part: LikertPart): string[] {
  const inPart = new Set(part.items.flatMap((item) => (item.dimension === undefined ? [] : [item.dimension])));
  return test.dimensions.filter((d) => inPart.has(d.key)).map((d) => d.key);
}

/** A part's scale as the scorers take it. */
const scaleOf = (part: { scale: { min: number; max: number } }): Scale => ({
  min: part.scale.min,
  max: part.scale.max,
});

/** The written answers the person didn't keep private, in the test's order, each with its prompt. */
function sharedWords(test: InstrumentV2, answers: AnswersV2): SharedWords[] {
  return readableParts(test, answers).flatMap((part) =>
    part.kind !== 'written'
      ? []
      : part.items.flatMap((item) => {
          const value = answers[item.key];
          if (item.private || !isRecord(value) || typeof value.text !== 'string') return [];
          // The database stores each answer with its prompt's `private`: either one marks it private.
          if (value.private === true || value.text.trim() === '') return [];
          return [{ key: item.key, prompt: item.text, text: value.text }];
        }),
  );
}

/** A two-column Likert answer's columns, in the part's column order, as numbers or `undefined`. */
function columnsOf(part: LikertPart, value: JsonValue | undefined): (number | undefined)[] {
  const columns = part.columns ?? [];
  return columns.map((c) => {
    const point = isRecord(value) ? value[c.key] : undefined;
    return typeof point === 'number' ? point : undefined;
  });
}

// ── Personality ───────────────────────────────────────────────────────────────────────────────────
/** The norm table for one scale and the person's group (else everyone's), as the scorer reads it. */
function normTable(test: InstrumentV2, scale: string, group: string | null): NormTable | undefined {
  const tables = test.norms?.scales.find((s) => s.scale === scale)?.tables;
  if (!tables) return undefined;
  const table = (group !== null ? tables.find((t) => t.group === group) : undefined) ?? tables.find((t) => !t.group);
  return table ? { points: table.points.map((p) => ({ raw: p.mean, percentile: p.percentile })) } : undefined;
}

/**
 * The norm tables for each form. The test's norms are of the full scales: at advanced every facet and domain is
 * compared; at basic, one item per facet is too short to compare, so only the domains (six items each) are.
 */
function personalityNorms(
  test: InstrumentV2,
  group: string | null,
): { basic: PersonalityNorms; advanced: PersonalityNorms } | undefined {
  if (!test.norms) return undefined;
  const table = (scale: string) => normTable(test, scale, group);
  const domains = Object.fromEntries((test.domains ?? []).map((d) => [d.key, table(d.key)]));
  const facets = Object.fromEntries(test.dimensions.map((d) => [d.key, table(d.key)]));
  return { basic: { domains }, advanced: { domains, facets } };
}

/** The group the person picked, when it is one of the test's norm groups. */
function pickedGroup(test: InstrumentV2, group: string | null | undefined) {
  return test.norms?.groups.find((g) => g.key === group) ?? null;
}

/** A type lens key that reads nothing: the lens is then `null`, as with an index that couldn't be scored. */
const NO_LENS = {
  sources: { EI: { domain: '' }, NS: { domain: '' }, FT: { domain: '' }, JP: { domain: '' }, AT: { domain: '' } },
  anchors: { Se: [], Si: [], Ne: [], Ni: [], Te: [], Ti: [], Fe: [], Fi: [] },
} as const;

function personality(input: ResultInputV2, options: ScoreOptionsV2): PersonalityOutcome {
  const test = input.instrument;
  const parts = likertParts(readableParts(test, input.answers), 'dimension');
  const domains = new Set((test.domains ?? []).map((d) => d.key));
  const part = parts.find((p) => measured(test, p).some((k) => test.dimensions.find((d) => d.key === k)?.domain));
  const facets = test.dimensions.flatMap((d) =>
    d.domain !== undefined && domains.has(d.domain) ? [{ key: d.key, domain: d.domain }] : [],
  );
  const group = pickedGroup(test, options.group);
  const norms = personalityNorms(test, group?.key ?? null);
  const report = test.report;
  const result = scorePersonality(
    {
      scale: part ? scaleOf(part) : { min: 1, max: 5 },
      domains: (test.domains ?? []).map((d) => d.key),
      facets,
      items: part ? plainItems(part) : [],
      stability: report?.stability ?? '',
      lens: report?.lens ?? NO_LENS,
      ...(report?.aspects
        ? { aspects: report.aspects.map((a) => ({ key: a.key, domain: a.domain, facets: a.facets })) }
        : {}),
    },
    numbers(input.answers),
    { allowed: input.level, ...(norms ? { norms } : {}) },
  );
  return {
    test: 'personality',
    result,
    norms: test.norms
      ? {
          sampleSize: test.norms.sample.size,
          group: group ? { key: group.key, label: group.label } : null,
          groups: test.norms.groups.map((g) => ({ key: g.key, label: g.label })),
        }
      : null,
  };
}

// ── Values ────────────────────────────────────────────────────────────────────────────────────────
/** A pile's place in the card sort by its points: 3 very important, 2 important, 1 less; others aren't counted. */
function pileOf(points: number | undefined): Pile | undefined {
  return points === 3 ? 'very' : points === 2 ? 'important' : points === 1 ? 'less' : undefined;
}

function cardSort(parts: readonly SimplePart[], answers: AnswersV2): CardSort | undefined {
  const part = parts.find((p): p is Extract<SimplePart, { kind: 'cards' }> => p.kind === 'cards');
  if (!part) return undefined;
  const points = new Map(part.piles.map((p) => [p.key, p.points]));
  const piles: Record<string, Pile | undefined> = {};
  const deck = part.cards.flatMap((card) => {
    if (card.dimension === undefined) return [];
    const pile = answers[card.key];
    piles[card.key] = typeof pile === 'string' ? pileOf(points.get(pile)) : undefined;
    return [{ key: card.key, value: card.dimension, basic: card.level === 'basic' }];
  });
  const rank = answers[part.key];
  const ranked =
    isRecord(rank) && Array.isArray(rank.order) ? rank.order.filter((k): k is string => typeof k === 'string') : [];
  return { deck, piles, ranked };
}

function values(input: ResultInputV2): ValuesOutcome {
  const test = input.instrument;
  const answers = numbers(input.answers);
  const parts = readableParts(test, input.answers);
  const report = test.report;
  const centred = likertParts(parts, 'centred')[0];
  const valueKeys = centred ? measured(test, centred) : [];
  const groups = (test.domains ?? [])
    .map((d) => d.key)
    .filter((g) => test.dimensions.some((d) => d.domain === g && valueKeys.includes(d.key)));
  const scored = scoreValues(
    {
      scale: centred ? scaleOf(centred) : { min: 1, max: 6 },
      values: valueKeys.map((k) => ({ key: k, group: test.dimensions.find((d) => d.key === k)?.domain ?? null })),
      groups,
      axes: (report?.axes ?? []).map((a) => ({ key: a.key, positive: a.positive, negative: a.negative })),
      tensionPairs: report?.tensions ?? [],
      items: centred ? plainItems(centred) : [],
    },
    answers,
    cardSort(parts, input.answers),
    input.level,
  );
  const top = scored.status === 'scored' ? scored.topValues : [];
  const bottom = scored.status === 'scored' ? scored.bottomValues : [];
  const advanced = input.level === 'advanced';

  // Meaning: the report key's four dimensions, else the first other scored part's, in order.
  const meaningPart = likertParts(parts, 'dimension').find((p) =>
    report?.meaning ? measured(test, p).includes(report.meaning.presence) : true,
  );
  const meaningDims = meaningPart ? measured(test, meaningPart) : [];
  const meaning =
    advanced && meaningPart
      ? scoreMeaning(
          {
            scale: scaleOf(meaningPart),
            presence: report?.meaning?.presence ?? meaningDims[0] ?? '',
            search: report?.meaning?.search ?? meaningDims[1] ?? '',
            callingPresence: report?.meaning?.callingPresence ?? meaningDims[2] ?? '',
            callingSearch: report?.meaning?.callingSearch ?? meaningDims[3] ?? '',
            items: plainItems(meaningPart).map((item) => ({ ...item, basic: true })),
          },
          answers,
        )
      : null;

  const sliders = parts.find((p): p is Extract<SimplePart, { kind: 'sliders' }> => p.kind === 'sliders');
  let lifestyle: LifestyleProfile | null = null;
  if (advanced && sliders) {
    const positions: Record<string, number | undefined> = {};
    const stars: string[] = [];
    for (const item of sliders.items) {
      const value = input.answers[item.key];
      if (!isRecord(value)) continue;
      if (typeof value.value === 'number') positions[item.key] = value.value;
      if (sliders.importance && value.importance === sliders.importance.max) stars.push(item.key);
    }
    lifestyle = lifestyleProfile(
      sliders.items.map((s) => ({
        key: s.key,
        left: s.left.dimension !== undefined ? { valueHint: s.left.dimension } : {},
        right: s.right.dimension !== undefined ? { valueHint: s.right.dimension } : {},
      })),
      positions,
      stars,
      top,
      bottom,
    );
  }

  // The unlived life: a gated section's two-column domains (now, then wished for), read only when opted in.
  let unlived: UnlivedLifeResult | null = null;
  if (advanced) {
    const rated = parts.find(
      (p): p is LikertPart =>
        p.kind === 'likert' && p.score === 'none' && (p.columns?.length ?? 0) >= 2 && isInsideGate(test, p.key),
    );
    if (rated) {
      const ratings = Object.fromEntries(
        rated.items.map((item) => {
          const [now, love] = columnsOf(rated, input.answers[item.key]);
          return [item.key, { now, love }];
        }),
      );
      if (rated.items.some((item) => ratings[item.key]?.now !== undefined))
        unlived = unlivedLife(
          rated.items.map((item) => item.key),
          ratings,
          top,
          linksOf(report),
        );
    }
  }
  return { test: 'values-why', values: scored, meaning, lifestyle, unlived, words: sharedWords(test, input.answers) };
}

/** Whether the part `key` sits inside a gated section. */
function isInsideGate(test: InstrumentV2, key: string): boolean {
  return test.parts.some((p) => p.kind === 'gated' && p.parts.some((inner) => inner.key === key));
}

// ── Strengths and careers ─────────────────────────────────────────────────────────────────────────
function strengths(input: ResultInputV2): StrengthsOutcome {
  const test = input.instrument;
  const answers = numbers(input.answers);
  const report = test.report;
  const parts = likertParts(readableParts(test, input.answers), 'dimension');
  const letters = new Map((report?.interests ?? []).map((e) => [e.dimension, e.letter]));
  const strengthPart = parts.find((p) => measured(test, p).some((k) => !letters.has(k)));
  const interestPart = letters.size > 0 ? parts.find((p) => measured(test, p).some((k) => letters.has(k))) : undefined;
  const strengthKeys = strengthPart ? measured(test, strengthPart).filter((k) => !letters.has(k)) : [];
  const strengthItems = strengthPart ? plainItems(strengthPart).filter((i) => !letters.has(i.dimension)) : [];
  const family = (k: string) => test.dimensions.find((d) => d.key === k)?.domain ?? '';
  const strengthsResult = scoreStrengths(
    {
      scale: strengthPart ? scaleOf(strengthPart) : { min: 1, max: 5 },
      strengths: strengthKeys.map((k) => ({ key: k, family: family(k) })),
      families: (test.domains ?? []).map((d) => d.key),
      items: strengthItems,
    },
    answers,
    input.level,
  );
  const interests = interestPart
    ? scoreInterests(
        {
          scale: scaleOf(interestPart),
          types: [...(report?.interests ?? [])]
            .sort((a, b) => INTEREST_LETTERS.indexOf(a.letter) - INTEREST_LETTERS.indexOf(b.letter))
            .map((e) => ({ key: e.dimension, letter: e.letter })),
          items: plainItems(interestPart).filter((i) => letters.has(i.dimension)),
        },
        answers,
        input.level,
      )
    : null;
  const map = report?.careers;
  const careers =
    map && map.length > 0 && strengthsResult.status === 'scored' && interests?.status === 'scored'
      ? matchCareers(
          map.map((c) => ({
            key: c.key,
            code: c.code,
            strengths: c.strengths,
            values: c.values,
            level: c.stage,
            workStyles: c.workStyles,
            cluster: c.cluster,
          })),
          (report.workStyles ?? []).map((w) => ({ key: w.key, bigFive: w.bigFive })),
          {
            interests: interests.scores,
            strengths: strengthsResult.scores.map((s) => ({ key: s.key, score: s.score })),
          },
          { level: strengthsResult.level },
        )
      : null;
  const careerTitles = Object.fromEntries((map ?? []).map((c) => [c.key, c.title]));
  return { test: 'strengths-career', strengths: strengthsResult, interests, careers, careerTitles };
}

// ── Archetypes ────────────────────────────────────────────────────────────────────────────────────
function archetypes(input: ResultInputV2): ArchetypeOutcome {
  const test = input.instrument;
  const answers = numbers(input.answers);
  const top = test.parts.filter((p): p is SimplePart => p.kind !== 'gated' && p.kind !== 'rater-form');
  const main = likertParts(top, 'dimension')[0];
  const extras: { -readonly [K in keyof ArchetypeExtras]: ArchetypeExtras[K] } = {};

  const scenarios: string[] = [];
  for (const part of top) {
    if (part.kind !== 'choice') continue;
    for (const item of part.items) {
      const picked = input.answers[item.key];
      if (!Array.isArray(picked)) continue;
      const options = item.options ?? part.options ?? [];
      for (const key of picked) {
        const dimension = options.find((o) => o.key === key)?.dimension;
        if (dimension !== undefined) scenarios.push(dimension);
      }
    }
  }
  if (scenarios.length > 0) extras.scenarios = scenarios;

  const forced: ForcedChoice[] = [];
  for (const part of top) {
    if (part.kind !== 'forced-choice') continue;
    for (const block of part.blocks) {
      const value = input.answers[block.key];
      if (!isRecord(value)) continue;
      const most = block.statements.find((s) => s.key === value.most)?.dimension;
      const least = block.statements.find((s) => s.key === value.least)?.dimension;
      if (most !== undefined && least !== undefined) forced.push({ most, least });
    }
  }
  if (forced.length > 0) extras.forcedChoice = forced;

  // The reflection: the first two scored Likert parts of an opened gated section, traps then admiration.
  const gated = test.parts.find((p): p is GatedPart => p.kind === 'gated' && optedIn(p, input.answers));
  const reflected = input.level === 'advanced' && gated !== undefined;
  if (reflected) {
    const [traps, admiration] = likertParts(gated.parts, 'dimension');
    const byDimension = (part: LikertPart | undefined) =>
      Object.fromEntries(
        (part?.items ?? []).flatMap((item) =>
          item.dimension === undefined ? [] : [[item.dimension, answers[item.key] ?? null]],
        ),
      );
    extras.shadow = { traps: byDimension(traps), admiration: byDimension(admiration) };
  }
  const result = scoreArchetypes(
    {
      scale: main ? scaleOf(main) : { min: 1, max: 5 },
      archetypes: main ? measured(test, main) : [],
      drives: (test.report?.drives ?? []).map((d) => ({ key: d.key, archetypes: d.archetypes, opposite: d.opposite })),
      items: main ? plainItems(main) : [],
    },
    answers,
    extras,
    input.level,
  );
  return { test: 'archetype-shadow', archetypes: result, reflected };
}

// ── Perception ────────────────────────────────────────────────────────────────────────────────────
/** The value of a `type:` tag, when it is one the scorer knows. */
function typeTag(tags: readonly string[] | undefined, allowed: readonly string[]): string | undefined {
  const value = tags?.find((t) => t.startsWith('type:'))?.slice('type:'.length);
  return value !== undefined && allowed.includes(value) ? value : undefined;
}

function perception(input: ResultInputV2, options: ScoreOptionsV2): PerceptionOutcome {
  const test = input.instrument;
  const answers = numbers(input.answers);
  const top = test.parts.filter((p): p is SimplePart => p.kind !== 'gated' && p.kind !== 'rater-form');
  const attributesPart = top.find(
    (p): p is LikertPart => p.kind === 'likert' && p.score === 'none' && (p.columns?.length ?? 0) >= 2,
  );
  const choiceItems = top.flatMap((p) =>
    p.kind === 'choice' ? p.items.map((item) => ({ item, options: item.options ?? p.options ?? [] })) : [],
  );
  const words = choiceItems[0]?.options ?? [];
  const key: PerceptionKey = {
    attributes: (attributesPart?.items ?? []).map((item) => ({
      key: item.key,
      type: (typeTag(item.tags, ['observable', 'evaluative', 'inner']) ?? 'observable') as AttributeType,
    })),
    adjectives: words.map((o) => {
      const type = typeTag(o.tags, ['observable', 'evaluative']) as 'observable' | 'evaluative' | undefined;
      return type ? { key: o.key, type } : { key: o.key };
    }),
    scale: attributesPart ? scaleOf(attributesPart) : { min: 1, max: 7 },
  };
  const picked = (index: number): string[] => {
    const value = choiceItems[index] ? input.answers[choiceItems[index].item.key] : undefined;
    return Array.isArray(value) ? value.filter((k): k is string => typeof k === 'string') : [];
  };
  const self: SelfView = {
    seenNow: picked(0),
    want: picked(1),
    ratings: Object.fromEntries(
      (attributesPart?.items ?? []).map((item) => {
        const [now, want] = attributesPart ? columnsOf(attributesPart, input.answers[item.key]) : [];
        return [item.key, { now: now ?? null, want: want ?? null }];
      }),
    ),
    ...(input.level === 'advanced' && choiceItems[2] ? { predicted: picked(2) } : {}),
  };
  const form = test.parts.find((p) => p.kind === 'rater-form');
  const raters = releaseRaters(options.raters ?? { status: 'none', answered: 0 }, form?.raters.showAfter, (pooled) =>
    ratersFromPool(key, self, pooled),
  );
  const equityPart = likertParts(top, 'dimension')[0];
  const equity =
    input.level === 'advanced' && equityPart
      ? brandEquity(
          { scale: scaleOf(equityPart), dimensions: measured(test, equityPart), items: plainItems(equityPart) },
          answers,
          raters.shown ? raters.result : undefined,
          linksOf(test.report),
          key.scale,
        )
      : null;
  return {
    test: 'brand-perception',
    self: selfView(key, self),
    equity,
    raters,
    words: sharedWords(test, input.answers),
  };
}

/**
 * Scores a finished take of one of the five tests at the level it finished: the test's own scorer (#618) on the
 * parts it reads, the norms for `options.group` (personality), and the raters' round when it is shown (perception).
 */
export function scoreTestV2(input: ResultInputV2, options: ScoreOptionsV2 = {}): TestResultV2 {
  const test = input.instrument.key;
  if (!isTestKey(test)) throw new RangeError(`"${test}" isn't one of the five tests.`);
  const outcome = ((): TestOutcome => {
    switch (test) {
      case 'personality':
        return personality(input, options);
      case 'values-why':
        return values(input);
      case 'strengths-career':
        return strengths(input);
      case 'archetype-shadow':
        return archetypes(input);
      case 'brand-perception':
        return perception(input, options);
    }
  })();
  return { test, sessionId: input.sessionId, level: input.level, completedAt: input.completedAt, outcome };
}
