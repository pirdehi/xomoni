// Tests v2 (#616, ADR-0060): the contract of Xomoni's five tests. A test is made of parts, since one test mixes kinds
// of question: Likert statements grouped into dimensions and domains on a scale of any length, forced choices (most
// and least like me), cards sorted into piles and then ranked, two-pole sliders, single or multiple choices, written
// prompts (skippable, private by default), gated sections (opt-in, 18 or over as the page asks it, never one of the
// section's own confirmations, with a mood check before and after),
// and the form other people answer about the person (its pages and links are #619's). Every part and every question
// has a level, basic (free) or advanced (paid), and the basic level is a part of the advanced one: advanced asks every
// question, basic only the basic ones, so moving up never asks an answered question again. The tests are private
// content, seeded from a private repository (ADR-0051) and non-clinical (ADR-0052); this is only the shape each must
// have, which the seed tool checks before it writes anything. The four tests of the first brand book keep their own
// contract (`instrument.ts`) until the new ones are switched on. Pure.
import { z } from 'zod';
import { INSTRUMENT_KEY_PATTERN, ITEM_KEY_PATTERN, type Instrument, parseInstrument } from './instrument';
import { reportKeyProblems, reportKeyV2 } from './report-key-v2';
import { issueLines, plainText } from './text';

/** The contract's version, as a v2 definition states it (`"schema": 2`) and `brand_instruments.schema_version` holds it. */
export const INSTRUMENT_SCHEMA_V2 = 2;

/**
 * The kind a v2 test's row has in `brand_instruments`: one kind for every test, since a test mixes kinds of part. The
 * first contract's rows keep `likert` or `questionnaire`.
 */
export const V2_ROW_KIND = 'parts';

/** The five tests, in the order a person takes them. */
export const TEST_KEYS = [
  'personality',
  'values-why',
  'strengths-career',
  'archetype-shadow',
  'brand-perception',
] as const;

/** One of the five tests. */
export type TestKey = (typeof TEST_KEYS)[number];

/** Whether `value` is one of the five tests' keys. */
export function isTestKey(value: unknown): value is TestKey {
  return typeof value === 'string' && (TEST_KEYS as readonly string[]).includes(value);
}

/** The two levels: basic is free and is the first part of advanced, which is paid (#620). */
export const LEVELS = ['basic', 'advanced'] as const;

/** A level of a test. */
export type Level = (typeof LEVELS)[number];

/** The kinds of part a test is made of. */
export const PART_KINDS = [
  'likert',
  'choice',
  'forced-choice',
  'cards',
  'sliders',
  'written',
  'gated',
  'rater-form',
] as const;

/** A kind of part. */
export type PartKind = (typeof PART_KINDS)[number];

/** The kinds a gated section may hold: any but another gated section or a rater form. */
export const GATED_PART_KINDS = ['likert', 'choice', 'forced-choice', 'cards', 'sliders', 'written'] as const;

/** The kinds a rater form may hold: what a person who knows them answers on a phone. */
export const RATER_PART_KINDS = ['likert', 'choice', 'written'] as const;

/**
 * How a Likert part is scored: by `dimension` (each dimension's mean, scaled to 0–100), `centred` (each answer against
 * the person's own mean over the part, so a habit of answering high or low counts for nothing), or `none` (the
 * answers are kept, not scored: a life domain rated now and wished for, say).
 */
export const SCORE_MODES = ['dimension', 'centred', 'none'] as const;

/** How a Likert part is scored. */
export type ScoreMode = (typeof SCORE_MODES)[number];

/**
 * A tag on an item, an option or a card, for the scoring and the reports (#618): a word, or a facet and its value
 * (`type:observable`, `trust:others`), as the knowledge base's tags are. Tags are scoring metadata, never shown.
 */
export const TAG_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}(?::[a-z0-9][a-z0-9-]{0,39})?$/;

/** The age a gated section asks the person to confirm again: the brand book's own (ADR-0052). */
export const ADULT_AGE = 18;

/**
 * A confirmation that asks the age, which a gated section's page asks itself from its `minAge` (#617: a test's own
 * "I am 18 or over" showed a second box): such a confirmation is refused.
 */
export const AGE_CONFIRMATION = /\b(?:18|eighteen)\b|\bor older\b|\byears old\b/i;

/** The fewest raters who must have answered before anything they said is shown (#619). */
export const RATER_MINIMUM = 3;

/** A scale's limits: its points are whole numbers from −10 to 10, at most 11 of them (0 to 10, say). */
export const SCALE_LIMITS = { lowest: -10, highest: 10, points: 11 } as const;

/** The contract's limits on how many of each thing a test holds. */
export const V2_LIMITS = {
  parts: 20,
  nestedParts: 12,
  dimensions: 80,
  domains: 20,
  likertItems: 300,
  choiceItems: 60,
  options: 80,
  blocks: 60,
  statements: { min: 3, max: 6 },
  cards: 80,
  piles: { min: 2, max: 5 },
  sliders: 60,
  written: 20,
  writtenLength: 4000,
  tags: 10,
} as const;

/** The longest answer to a written prompt that names no `maxLength`, in characters. */
export const DEFAULT_WRITTEN_LENGTH = 2000;

type Path = (string | number)[];

const testKey = z
  .string()
  .regex(INSTRUMENT_KEY_PATTERN, 'Use 1 to 40 of a-z, 0-9 and -, starting with a letter or digit.');
const key = z.string().regex(ITEM_KEY_PATTERN, 'Use 1 to 40 of a-z, 0-9, _ and -, starting with a letter or digit.');
const level = z.enum(LEVELS, { error: 'A level is basic or advanced.' });
const tags = z
  .array(z.string().regex(TAG_PATTERN, 'A tag is a word, or a facet and a value: "type:observable".'))
  .max(V2_LIMITS.tags)
  .superRefine((list, ctx) => {
    list.forEach((tag, index) => {
      if (list.indexOf(tag) !== index)
        ctx.addIssue({ code: 'custom', message: `The tag "${tag}" is there twice.`, path: [index] });
    });
  });
const point = z
  .int('A point of a scale is a whole number.')
  .min(SCALE_LIMITS.lowest, `A point is at least ${SCALE_LIMITS.lowest}.`)
  .max(SCALE_LIMITS.highest, `A point is at most ${SCALE_LIMITS.highest}.`);
const anchor = z.strictObject({ point, label: plainText(60) });
type Anchor = z.output<typeof anchor>;

/** Adds an issue at `path`. */
function problem(ctx: z.RefinementCtx, path: Path, message: string): void {
  ctx.addIssue({ code: 'custom', message, path });
}

/** Anchors' problems: each a point of the scale, going up, each point once, both ends anchored. */
function anchorProblems(anchors: readonly Anchor[], min: number, max: number, ctx: z.RefinementCtx, path: Path): void {
  anchors.forEach((a, index) => {
    if (a.point < min || a.point > max) problem(ctx, [...path, index, 'point'], 'An anchor is a point of the scale.');
    const before = anchors[index - 1];
    if (before && a.point <= before.point)
      problem(ctx, [...path, index, 'point'], 'Anchors go up the scale, each point once.');
  });
  // Fewer than two anchors were refused by the list's own minimum.
  if (anchors.length >= 2 && (anchors[0]?.point !== min || anchors.at(-1)?.point !== max))
    problem(ctx, path, 'Anchor both ends of the scale.');
}

/**
 * A scale: whole points from `min` to `max` (2 to 11 of them: 1–5, 1–6, 1–7, 0–10, −3 to 3), named either by a label
 * for each point or by anchors (at least its two ends: `{ point, label }`, going up).
 */
const scale = z
  .strictObject({
    min: point,
    max: point,
    labels: z.array(plainText(60)).optional(),
    anchors: z.array(anchor).min(2, 'Anchor both ends of the scale.').optional(),
  })
  .superRefine((value, ctx) => {
    if (value.max <= value.min) {
      problem(ctx, ['max'], 'max must be above min.');
      return;
    }
    const points = value.max - value.min + 1;
    if (points > SCALE_LIMITS.points) problem(ctx, ['max'], `A scale has at most ${SCALE_LIMITS.points} points.`);
    if (value.labels && value.anchors) problem(ctx, [], 'Give the scale its labels or its anchors, not both.');
    else if (!value.labels && !value.anchors)
      problem(ctx, [], 'Give the scale a label for each point, or anchors for its ends.');
    if (value.labels && value.labels.length !== points)
      problem(ctx, ['labels'], 'One label for each point of the scale.');
    if (value.anchors) anchorProblems(value.anchors, value.min, value.max, ctx, ['anchors']);
  });

/** A scale's shape: its points, and its labels or anchors. */
export type Scale = z.output<typeof scale>;

const dimension = z.strictObject({
  key,
  name: plainText(100),
  description: plainText(2000),
  domain: key.optional(),
});

const domain = z.strictObject({ key, name: plainText(100), description: plainText(2000) });

const httpsUrl = z.url({ protocol: /^https?$/, error: 'A link is an http(s) address.' });

/**
 * Where a test's items come from, when they aren't Xomoni's own words (a public-domain item pool used verbatim, say):
 * the credit and its links, shown in the results page's sources list with the test's `references`.
 */
const attribution = z.strictObject({
  text: plainText(1000),
  urls: z.array(httpsUrl).max(5).default([]),
});

/**
 * One of a test's scientific and research sources, as the results page lists them under *Scientific and research
 * sources* (rendered `rel="nofollow noopener noreferrer"`, in a new tab, #617): its citation in plain text, and an
 * https link or none (`""`). A norm sample's credit is one of them.
 */
const reference = z.strictObject({
  cite: plainText(1000),
  url: z.union([
    z.literal(''),
    z.url({ protocol: /^https$/, error: 'A reference links to an https page, or to none ("").' }),
  ]),
});

/** A point of a norm table: a raw mean score on the scale, and the percentile of the norm sample at or below it. */
const normPoint = z.strictObject({
  mean: z.number().min(SCALE_LIMITS.lowest).max(SCALE_LIMITS.highest),
  percentile: z.number().min(0, 'A percentile is 0 to 100.').max(100, 'A percentile is 0 to 100.'),
});

/** One group's table for one scored scale, or everyone's when it names no group. */
const normTable = z
  .strictObject({
    group: key.optional(),
    points: z.array(normPoint).min(2, 'A table has at least two points.').max(200),
  })
  .superRefine((table, ctx) => {
    table.points.forEach((p, index) => {
      const before = table.points[index - 1];
      if (!before) return;
      if (p.mean <= before.mean) problem(ctx, ['points', index, 'mean'], 'The means go up, each once.');
      if (p.percentile < before.percentile)
        problem(ctx, ['points', index, 'percentile'], 'A higher mean never has a lower percentile.');
    });
  });

/**
 * Population norms (#618 reads them): the sample's description, the groups it is split by (sex and age band, say),
 * and for each scored scale (a dimension or a domain) a percentile lookup from the raw mean score, per group or for
 * everyone. Optional: a test of Xomoni's own items has none yet, and is shown only against the person's own profile.
 */
const norms = z
  .strictObject({
    sample: z.strictObject({
      name: plainText(200),
      size: z.int().min(1),
      source: plainText(1000),
      licence: plainText(200),
      url: httpsUrl.optional(),
    }),
    groups: z
      .array(z.strictObject({ key, label: plainText(100) }))
      .max(40)
      .default([]),
    scales: z
      .array(z.strictObject({ scale: key, tables: z.array(normTable).min(1).max(40) }))
      .min(1)
      .max(V2_LIMITS.dimensions + V2_LIMITS.domains),
  })
  .superRefine((value, ctx) => {
    uniqueKeys(value.groups, ['groups'], ctx);
    const groups = new Set(value.groups.map((g) => g.key));
    const scales = new Set<string>();
    value.scales.forEach((s, index) => {
      if (scales.has(s.scale)) problem(ctx, ['scales', index, 'scale'], `The scale "${s.scale}" is normed twice.`);
      scales.add(s.scale);
      const seen = new Set<string>();
      s.tables.forEach((t, j) => {
        const name = t.group ?? '';
        if (t.group !== undefined && !groups.has(t.group))
          problem(ctx, ['scales', index, 'tables', j, 'group'], `No group "${t.group}".`);
        if (seen.has(name))
          problem(
            ctx,
            ['scales', index, 'tables', j],
            t.group ? `Group "${t.group}" has two tables.` : 'Two tables for everyone.',
          );
        seen.add(name);
      });
    });
  });

const partHeader = {
  key,
  title: plainText(200).optional(),
  intro: plainText(4000).optional(),
};

/** A part's level: said at the top of a test; inside a gated section or a rater form, its parent's unless it says one. */
const topLevel = level;
const nestedLevel = level.optional();
type LevelField = typeof topLevel | typeof nestedLevel;

/** Keys that must be unique within a list, reported at the second one. */
function uniqueKeys(list: readonly { key: string }[], path: Path, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  list.forEach((entry, index) => {
    if (seen.has(entry.key)) problem(ctx, [...path, index, 'key'], `The key "${entry.key}" is used twice.`);
    seen.add(entry.key);
  });
}

// ── Likert ────────────────────────────────────────────────────────────────────────────────────────
const likertItem = z.strictObject({
  key,
  level: level.optional(),
  text: plainText(1000),
  label: plainText(100).optional(),
  dimension: key.optional(),
  reverse: z.boolean().default(false),
  tags: tags.optional(),
});

const column = z.strictObject({
  key,
  label: plainText(100),
  anchors: z.array(anchor).min(2, 'Anchor both ends of the scale.').optional(),
});

const likertFields = {
  ...partHeader,
  kind: z.literal('likert'),
  stem: plainText(200).optional(),
  scale,
  score: z.enum(SCORE_MODES, { error: 'Score by dimension, centred, or none.' }).default('dimension'),
  columns: z.array(column).min(2, 'Two or three columns, or none.').max(3, 'Two or three columns, or none.').optional(),
  unknownLabel: plainText(60).optional(),
  items: z.array(likertItem).min(1).max(V2_LIMITS.likertItems),
};

/** A Likert part's own rules: its scoring mode against its items, and its columns against its scale. */
function likertProblems(part: z.output<z.ZodObject<typeof likertFields>>, ctx: z.RefinementCtx): void {
  part.items.forEach((item, index) => {
    if (part.score === 'none') {
      if (item.dimension !== undefined)
        problem(ctx, ['items', index, 'dimension'], 'A part that isn’t scored names no dimension.');
      if (item.reverse) problem(ctx, ['items', index, 'reverse'], 'Only a scored item is reversed.');
    } else if (item.dimension === undefined)
      problem(ctx, ['items', index, 'dimension'], 'Name the dimension this item scores.');
  });
  if (part.score === 'centred' && new Set(part.items.map((item) => item.dimension)).size < 2)
    problem(ctx, ['score'], 'Centred scoring needs at least two dimensions.');
  uniqueKeys(part.columns ?? [], ['columns'], ctx);
  part.columns?.forEach((c, index) => {
    if (c.anchors) anchorProblems(c.anchors, part.scale.min, part.scale.max, ctx, ['columns', index, 'anchors']);
  });
}

/** A Likert part, its level as `lvl` has it. */
function likertPart<L extends LevelField>(lvl: L) {
  return z.strictObject({ ...likertFields, level: lvl }).superRefine(likertProblems);
}

// ── Choice ────────────────────────────────────────────────────────────────────────────────────────
const option = z.strictObject({ key, text: plainText(200), dimension: key.optional(), tags: tags.optional() });

const pick = z
  .strictObject({ min: z.int().min(1, 'Pick at least one.').max(V2_LIMITS.options), max: z.int().min(1) })
  .refine((value) => value.min <= value.max, { message: 'min is at most max.', path: ['min'] });

const choiceItem = z.strictObject({
  key,
  level: level.optional(),
  text: plainText(1000),
  help: plainText(1000).optional(),
  options: z.array(option).min(2).max(V2_LIMITS.options).optional(),
  pick: pick.default({ min: 1, max: 1 }),
  required: z.boolean().default(true),
});

const choiceFields = {
  ...partHeader,
  kind: z.literal('choice'),
  options: z.array(option).min(2).max(V2_LIMITS.options).optional(),
  items: z.array(choiceItem).min(1).max(V2_LIMITS.choiceItems),
};

/** A choice part's rules: each question has its own options or the part's, never both, and can pick that many. */
function choiceProblems(part: z.output<z.ZodObject<typeof choiceFields>>, ctx: z.RefinementCtx): void {
  if (part.options) uniqueKeys(part.options, ['options'], ctx);
  part.items.forEach((item, index) => {
    if (item.options && part.options) {
      problem(ctx, ['items', index, 'options'], 'This question has its own options and the part’s; keep one.');
      return;
    }
    const options = item.options ?? part.options;
    if (!options) {
      problem(ctx, ['items', index, 'options'], 'Give the question its options, or the part shared ones.');
      return;
    }
    if (item.options) uniqueKeys(item.options, ['items', index, 'options'], ctx);
    if (item.pick.max > options.length)
      problem(ctx, ['items', index, 'pick', 'max'], `There are only ${options.length} options to pick from.`);
  });
}

/** A choice part, its level as `lvl` has it. */
function choicePart<L extends LevelField>(lvl: L) {
  return z.strictObject({ ...choiceFields, level: lvl }).superRefine(choiceProblems);
}

// ── Forced choice ─────────────────────────────────────────────────────────────────────────────────
const statement = z.strictObject({ key, text: plainText(300), dimension: key });

const block = z
  .strictObject({
    key,
    level: level.optional(),
    statements: z
      .array(statement)
      .min(V2_LIMITS.statements.min, 'A block has 3 to 6 statements.')
      .max(V2_LIMITS.statements.max, 'A block has 3 to 6 statements.'),
  })
  .superRefine((value, ctx) => {
    uniqueKeys(value.statements, ['statements'], ctx);
    const seen = new Set<string>();
    value.statements.forEach((s, index) => {
      if (seen.has(s.dimension))
        problem(ctx, ['statements', index, 'dimension'], 'A block’s statements measure different dimensions.');
      seen.add(s.dimension);
    });
  });

/** A forced-choice part (most and least like me, block by block), its level as `lvl` has it. */
function forcedChoicePart<L extends LevelField>(lvl: L) {
  return z.strictObject({
    ...partHeader,
    kind: z.literal('forced-choice'),
    level: lvl,
    labels: z.strictObject({ most: plainText(60), least: plainText(60) }),
    blocks: z.array(block).min(1).max(V2_LIMITS.blocks),
  });
}

// ── Cards ─────────────────────────────────────────────────────────────────────────────────────────
const pile = z.strictObject({
  key,
  label: plainText(100),
  points: z.int().min(0).max(10),
  maxShare: z.number().gt(0, 'A share is above 0.').max(1, 'A share is at most 1.').optional(),
});

const card = z.strictObject({
  key,
  level: level.optional(),
  name: plainText(100),
  meaning: plainText(300).optional(),
  dimension: key.optional(),
  tags: tags.optional(),
});

const cardsFields = {
  ...partHeader,
  kind: z.literal('cards'),
  piles: z.array(pile).min(V2_LIMITS.piles.min, 'Two to five piles.').max(V2_LIMITS.piles.max, 'Two to five piles.'),
  cards: z.array(card).min(2).max(V2_LIMITS.cards),
  rank: z
    .strictObject({
      from: z.array(key).min(1),
      basic: z.int().min(1).max(20).optional(),
      advanced: z.int().min(1).max(20),
    })
    .optional(),
  note: z
    .strictObject({ level: level.optional(), prompt: plainText(300), maxLength: z.int().min(1).max(1000) })
    .optional(),
};

/** A cards part's own rules: its piles, the piles its ranking draws from, and how many it ranks. */
function cardsProblems(part: z.output<z.ZodObject<typeof cardsFields>>, ctx: z.RefinementCtx): void {
  uniqueKeys(part.piles, ['piles'], ctx);
  if (!part.rank) return;
  const piles = new Set(part.piles.map((p) => p.key));
  part.rank.from.forEach((from, index) => {
    if (!piles.has(from)) problem(ctx, ['rank', 'from', index], `No pile "${from}".`);
    else if (part.rank?.from.indexOf(from) !== index) problem(ctx, ['rank', 'from', index], 'Each pile once.');
  });
  const { basic, advanced } = part.rank;
  if (basic !== undefined && advanced < basic)
    problem(ctx, ['rank', 'advanced'], 'The advanced level ranks at least as many cards as the basic one.');
  if (advanced > part.cards.length)
    problem(ctx, ['rank', 'advanced'], `There are only ${part.cards.length} cards to rank.`);
}

/** A cards part (sorted into piles, then the top ranked), its level as `lvl` has it. */
function cardsPart<L extends LevelField>(lvl: L) {
  return z.strictObject({ ...cardsFields, level: lvl }).superRefine(cardsProblems);
}

// ── Sliders ───────────────────────────────────────────────────────────────────────────────────────
const pole = z.strictObject({ label: plainText(100), meaning: plainText(300).optional(), dimension: key.optional() });

const slider = z.strictObject({ key, level: level.optional(), left: pole, right: pole, tags: tags.optional() });

/** A part of two-pole sliders, its level as `lvl` has it: the scale is centred on 0 (−3 to 3, say). */
function slidersPart<L extends LevelField>(lvl: L) {
  return z
    .strictObject({
      ...partHeader,
      kind: z.literal('sliders'),
      level: lvl,
      scale,
      importance: z.strictObject({ max: z.int().min(2).max(10), label: plainText(100) }).optional(),
      items: z.array(slider).min(1).max(V2_LIMITS.sliders),
    })
    .superRefine((part, ctx) => {
      if (part.scale.min !== -part.scale.max)
        problem(ctx, ['scale', 'min'], 'A two-pole slider is centred on 0: its min is −max.');
    });
}

// ── Written ───────────────────────────────────────────────────────────────────────────────────────
const writtenItem = z.strictObject({
  key,
  level: level.optional(),
  text: plainText(1000),
  help: plainText(1000).optional(),
  lines: z.enum(['one', 'many'], { error: 'One line or many.' }).default('many'),
  maxLength: z.int().min(1).max(V2_LIMITS.writtenLength).default(DEFAULT_WRITTEN_LENGTH),
  skippable: z.boolean().default(true),
  private: z.boolean().default(true),
  timerMinutes: z.int().min(1).max(30).optional(),
});

/**
 * A part of written prompts, its level as `lvl` has it. Each is skippable unless it says not, and private unless it
 * says not: a private answer is the person's own, kept out of the reports and the brand AI's input unless they share
 * it (#621, #622).
 */
function writtenPart<L extends LevelField>(lvl: L) {
  return z.strictObject({
    ...partHeader,
    kind: z.literal('written'),
    level: lvl,
    items: z.array(writtenItem).min(1).max(V2_LIMITS.written),
  });
}

// ── Gated sections and rater forms ────────────────────────────────────────────────────────────────
const gatedPart = z.discriminatedUnion(
  'kind',
  [
    likertPart(nestedLevel),
    choicePart(nestedLevel),
    forcedChoicePart(nestedLevel),
    cardsPart(nestedLevel),
    slidersPart(nestedLevel),
    writtenPart(nestedLevel),
  ],
  { error: `A gated section holds only ${GATED_PART_KINDS.join(', ')} parts.` },
);

const raterPart = z.discriminatedUnion(
  'kind',
  [likertPart(nestedLevel), choicePart(nestedLevel), writtenPart(nestedLevel)],
  {
    error: `A rater form holds only ${RATER_PART_KINDS.join(', ')} parts.`,
  },
);

const moodQuestion = z.strictObject({ key, text: plainText(300) });

const gated = z
  .strictObject({
    ...partHeader,
    kind: z.literal('gated'),
    level: topLevel,
    title: plainText(200),
    gate: z.strictObject({
      text: plainText(4000),
      confirm: z
        .array(z.strictObject({ key, text: plainText(300) }))
        .min(1, 'Ask for at least one confirmation.')
        .max(5),
      decline: plainText(1000).optional(),
    }),
    minAge: z.literal(ADULT_AGE, {
      error: `A gated section is for people ${ADULT_AGE} or over: its minAge is ${ADULT_AGE}.`,
    }),
    mood: z
      .strictObject({ scale, before: moodQuestion, after: moodQuestion, lowAt: point })
      .refine((m) => m.lowAt >= m.scale.min && m.lowAt <= m.scale.max, {
        message: 'The low mark is a point of the mood’s scale.',
        path: ['lowAt'],
      }),
    parts: z.array(gatedPart).min(1).max(V2_LIMITS.nestedParts),
  })
  .superRefine((part, ctx) => {
    uniqueKeys(part.gate.confirm, ['gate', 'confirm'], ctx);
    part.gate.confirm.forEach((c, index) => {
      if (AGE_CONFIRMATION.test(c.text))
        problem(
          ctx,
          ['gate', 'confirm', index, 'text'],
          `The page asks the age itself (minAge ${String(ADULT_AGE)}): leave it out of the confirmations.`,
        );
    });
  });

const raterForm = z
  .strictObject({
    key,
    kind: z.literal('rater-form'),
    level: topLevel,
    title: plainText(200),
    intro: plainText(4000),
    raters: z.strictObject({
      min: z.int().min(1).max(50),
      max: z.int().min(1).max(50),
      showAfter: z
        .int()
        .min(RATER_MINIMUM, `Nothing from raters is shown until at least ${RATER_MINIMUM} have answered.`)
        .max(50),
    }),
    parts: z.array(raterPart).min(1).max(V2_LIMITS.nestedParts),
  })
  .superRefine((part, ctx) => {
    if (part.raters.min > part.raters.max) problem(ctx, ['raters', 'min'], 'min is at most max.');
    if (part.raters.showAfter > part.raters.max)
      problem(ctx, ['raters', 'showAfter'], 'Results would never show: showAfter is at most max.');
  });

const part = z.discriminatedUnion(
  'kind',
  [
    likertPart(topLevel),
    choicePart(topLevel),
    forcedChoicePart(topLevel),
    cardsPart(topLevel),
    slidersPart(topLevel),
    writtenPart(topLevel),
    gated,
    raterForm,
  ],
  { error: `A part's kind is one of ${PART_KINDS.join(', ')}.` },
);

type DraftPart = z.output<typeof part>;
type DraftSimple = z.output<typeof gatedPart>;

// ── The test as a whole ───────────────────────────────────────────────────────────────────────────
/** Something keyed, and where it is in the definition. */
interface Found {
  readonly key: string;
  readonly path: Path;
}

/** A level a question or a part says (or leaves to its parent), where it says it, and whether it is a question. */
interface Stated {
  readonly level: Level | undefined;
  readonly path: Path;
  readonly question: boolean;
}

/** What a simple part holds, for the test-wide rules: its answers' keys, the dimensions it scores, its levels. */
interface Facts {
  readonly keys: Found[];
  readonly dimensions: Found[];
  readonly levels: Stated[];
}

/** The keys, the dimensions and the levels of a part that isn't gated or a rater form. */
function factsOf(p: DraftSimple, path: Path): Facts {
  const facts: Facts = { keys: [], dimensions: [], levels: [] };
  const keyed = (entry: { key: string; level?: Level | undefined }, at: Path) => {
    facts.keys.push({ key: entry.key, path: [...at, 'key'] });
    facts.levels.push({ level: entry.level, path: [...at, 'level'], question: true });
  };
  const scores = (value: string | undefined, at: Path) => {
    if (value !== undefined) facts.dimensions.push({ key: value, path: [...at, 'dimension'] });
  };
  switch (p.kind) {
    case 'likert':
      p.items.forEach((item, i) => {
        keyed(item, [...path, 'items', i]);
        scores(item.dimension, [...path, 'items', i]);
      });
      break;
    case 'choice':
      p.options?.forEach((o, j) => scores(o.dimension, [...path, 'options', j]));
      p.items.forEach((item, i) => {
        keyed(item, [...path, 'items', i]);
        item.options?.forEach((o, j) => scores(o.dimension, [...path, 'items', i, 'options', j]));
      });
      break;
    case 'forced-choice':
      p.blocks.forEach((b, i) => {
        keyed(b, [...path, 'blocks', i]);
        b.statements.forEach((s, j) => scores(s.dimension, [...path, 'blocks', i, 'statements', j]));
      });
      break;
    case 'cards':
      p.cards.forEach((c, i) => {
        keyed(c, [...path, 'cards', i]);
        scores(c.dimension, [...path, 'cards', i]);
      });
      if (p.note) facts.levels.push({ level: p.note.level, path: [...path, 'note', 'level'], question: false });
      break;
    case 'sliders':
      p.items.forEach((s, i) => {
        keyed(s, [...path, 'items', i]);
        scores(s.left.dimension, [...path, 'items', i, 'left']);
        scores(s.right.dimension, [...path, 'items', i, 'right']);
      });
      break;
    case 'written':
      p.items.forEach((item, i) => keyed(item, [...path, 'items', i]));
      break;
  }
  return facts;
}

/** The level a part or question has: its own, else its parent's. */
function effective(own: Level | undefined, parent: Level): Level {
  return own ?? parent;
}

/**
 * The level rules of one simple part whose level is `lvl`: an advanced part holds no basic question (basic must be a
 * part of advanced), and a cards part ranks at basic only what basic sorts. Returns whether it asks anything at basic.
 */
function simpleLevelProblems(p: DraftSimple, lvl: Level, facts: Facts, path: Path, ctx: z.RefinementCtx): boolean {
  for (const stated of facts.levels)
    if (lvl === 'advanced' && stated.level === 'basic')
      problem(ctx, stated.path, 'An advanced part can’t hold a basic question.');
  if (p.kind === 'cards' && p.rank) {
    const basicCards = p.cards.filter((c) => effective(c.level, lvl) === 'basic').length;
    const { basic } = p.rank;
    if (basic === undefined && basicCards > 0)
      problem(ctx, [...path, 'rank', 'basic'], 'Say how many cards the basic level ranks.');
    else if (basic !== undefined && basicCards === 0)
      problem(ctx, [...path, 'rank', 'basic'], 'No card is sorted at the basic level; leave basic out.');
    else if (basic !== undefined && basic > basicCards)
      problem(ctx, [...path, 'rank', 'basic'], `The basic level sorts only ${basicCards} cards.`);
  }
  return facts.levels.some((stated) => stated.question && effective(stated.level, lvl) === 'basic');
}

/** The test's domains and dimensions: unique, each dimension's domain there, each domain holding a dimension. */
function dimensionProblems(test: DraftV2, ctx: z.RefinementCtx): void {
  const domains = test.domains ?? [];
  uniqueKeys(domains, ['domains'], ctx);
  uniqueKeys(test.dimensions, ['dimensions'], ctx);
  const domainKeys = new Set(domains.map((d) => d.key));
  test.dimensions.forEach((d, index) => {
    if (d.domain !== undefined && !domainKeys.has(d.domain))
      problem(ctx, ['dimensions', index, 'domain'], `No domain "${d.domain}".`);
  });
  domains.forEach((d, index) => {
    if (!test.dimensions.some((dim) => dim.domain === d.key))
      problem(ctx, ['domains', index], `No dimension is in the domain "${d.key}".`);
  });
}

/** Reports a key found twice in one namespace. */
function namespaceProblems(found: readonly Found[], ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  for (const entry of found) {
    if (seen.has(entry.key)) problem(ctx, entry.path, `The key "${entry.key}" is used twice in this test.`);
    seen.add(entry.key);
  }
}

/**
 * The test-wide rules: one namespace for the keys a person's answers are kept under (each rater form has its own,
 * since its questions may mirror the person's), every dimension named there and measured by something, and the levels:
 * an advanced part holds no basic question, and the basic level asks something.
 */
function testProblems(test: DraftV2, ctx: z.RefinementCtx): void {
  dimensionProblems(test, ctx);
  // A test with no part was refused already; its dimensions and levels would only repeat that.
  if (test.parts.length === 0) return;
  const keys: Found[] = [];
  const dimensions: Found[] = [];
  // Set inside the loop's callbacks, which TypeScript's narrowing doesn't follow.
  const asked = { basic: false };
  test.parts.forEach((p: DraftPart, index) => {
    const path: Path = ['parts', index];
    keys.push({ key: p.key, path: [...path, 'key'] });
    if (p.kind !== 'gated' && p.kind !== 'rater-form') {
      const facts = factsOf(p, path);
      keys.push(...facts.keys);
      dimensions.push(...facts.dimensions);
      asked.basic = simpleLevelProblems(p, p.level, facts, path, ctx) || asked.basic;
      return;
    }
    const own: Found[] = p.kind === 'gated' ? keys : [];
    if (p.kind === 'gated')
      own.push(
        { key: p.mood.before.key, path: [...path, 'mood', 'before', 'key'] },
        { key: p.mood.after.key, path: [...path, 'mood', 'after', 'key'] },
      );
    p.parts.forEach((n, j) => {
      const at: Path = [...path, 'parts', j];
      own.push({ key: n.key, path: [...at, 'key'] });
      if (p.level === 'advanced' && n.level === 'basic')
        problem(ctx, [...at, 'level'], 'An advanced part can’t hold a basic question.');
      const facts = factsOf(n, at);
      own.push(...facts.keys);
      dimensions.push(...facts.dimensions);
      const asks = simpleLevelProblems(n, effective(n.level, p.level), facts, at, ctx);
      if (p.kind === 'gated') asked.basic = asks || asked.basic;
    });
    if (p.kind === 'rater-form') namespaceProblems(own, ctx);
  });
  namespaceProblems(keys, ctx);

  const known = new Set(test.dimensions.map((d) => d.key));
  for (const found of dimensions) if (!known.has(found.key)) problem(ctx, found.path, `No dimension "${found.key}".`);
  const measured = new Set(dimensions.map((found) => found.key));
  test.dimensions.forEach((d, index) => {
    if (!measured.has(d.key)) problem(ctx, ['dimensions', index], `Nothing in this test measures "${d.key}".`);
  });
  if (!asked.basic) problem(ctx, ['parts'], 'The basic level asks nothing: make at least one part basic.');
  if (test.norms) normProblems(test, test.norms, ctx);
  if (test.report)
    for (const found of reportKeyProblems(test.report, {
      dimensions: known,
      domains: new Set((test.domains ?? []).map((d) => d.key)),
    }))
      problem(ctx, ['report', ...found.path], found.message);
}

/**
 * The norms against the test: each normed scale is a dimension a Likert part scores, or a domain of such dimensions,
 * and each table's means lie on that part's scale.
 */
function normProblems(test: DraftV2, given: NonNullable<DraftV2['norms']>, ctx: z.RefinementCtx): void {
  // Each scored dimension's range, or null when a scale it is on was refused already (its means aren't checked then).
  const ranges = new Map<string, { min: number; max: number } | null>();
  const note = (p: DraftPart | DraftSimple) => {
    if (p.kind !== 'likert' || p.score === 'none') return;
    const valid = p.scale.max > p.scale.min;
    for (const item of p.items) {
      if (item.dimension === undefined) continue;
      const known = ranges.get(item.dimension);
      ranges.set(
        item.dimension,
        !valid || known === null
          ? null
          : {
              min: Math.min(known?.min ?? p.scale.min, p.scale.min),
              max: Math.max(known?.max ?? p.scale.max, p.scale.max),
            },
      );
    }
  };
  for (const p of test.parts) {
    note(p);
    if (p.kind === 'gated') p.parts.forEach(note);
  }
  for (const d of test.domains ?? []) {
    const inside = test.dimensions.filter((dim) => dim.domain === d.key && ranges.has(dim.key));
    if (!inside.length) continue;
    const scored = inside.map((dim) => ranges.get(dim.key) ?? null);
    ranges.set(
      d.key,
      scored.some((r) => r === null)
        ? null
        : { min: Math.min(...scored.map((r) => r?.min ?? 0)), max: Math.max(...scored.map((r) => r?.max ?? 0)) },
    );
  }
  given.scales.forEach((s, index) => {
    if (!ranges.has(s.scale)) {
      problem(
        ctx,
        ['norms', 'scales', index, 'scale'],
        `"${s.scale}" isn’t a dimension or domain a Likert part scores.`,
      );
      return;
    }
    const range = ranges.get(s.scale);
    if (!range) return;
    s.tables.forEach((t, j) =>
      t.points.forEach((p, k) => {
        if (p.mean < range.min || p.mean > range.max)
          problem(ctx, ['norms', 'scales', index, 'tables', j, 'points', k, 'mean'], 'A mean lies on the scale.');
      }),
    );
  });
}

const v2Fields = z.strictObject({
  schema: z.literal(INSTRUMENT_SCHEMA_V2, { error: 'A v2 test says "schema": 2.' }),
  key: testKey,
  version: z.int().min(1).max(1_000_000),
  title: plainText(200),
  intro: plainText(4000),
  minutes: z.strictObject({ basic: z.int().min(1).max(120), advanced: z.int().min(1).max(240) }).optional(),
  attribution: attribution.optional(),
  references: z.array(reference).max(30).default([]),
  domains: z.array(domain).max(V2_LIMITS.domains).optional(),
  dimensions: z.array(dimension).max(V2_LIMITS.dimensions).default([]),
  norms: norms.optional(),
  /** The report key (#621, ADR-0062): what the results need beyond the items' scoring key; private like it. */
  report: reportKeyV2.optional(),
  parts: z.array(part).min(1).max(V2_LIMITS.parts),
});

type DraftV2 = z.output<typeof v2Fields>;

/** `T` with every `level` it holds, at any depth, filled in. */
type Filled<T> = T extends readonly (infer U)[]
  ? Filled<U>[]
  : T extends object
    ? { [K in keyof T]: Filled<T[K]> } & ('level' extends keyof T ? { level: Level } : unknown)
    : T;

/** An entry with its level filled from its parent's. */
function fill<T extends { level?: Level | undefined }>(entry: T, parent: Level): T & { level: Level } {
  return { ...entry, level: effective(entry.level, parent) };
}

/** A simple part with every level filled in. */
function fillSimple(p: DraftSimple, parent: Level): Filled<DraftSimple> {
  const lvl = effective(p.level, parent);
  const filled = (() => {
    switch (p.kind) {
      case 'likert':
      case 'choice':
      case 'sliders':
      case 'written':
        return { ...p, level: lvl, items: p.items.map((item: { level?: Level | undefined }) => fill(item, lvl)) };
      case 'forced-choice':
        return { ...p, level: lvl, blocks: p.blocks.map((b) => fill(b, lvl)) };
      case 'cards':
        return {
          ...p,
          level: lvl,
          cards: p.cards.map((c) => fill(c, lvl)),
          ...(p.note ? { note: fill(p.note, lvl) } : {}),
        };
    }
  })();
  // Each branch fills exactly the levels `Filled` names; TypeScript can't follow the union through the spread.
  return filled as Filled<DraftSimple>;
}

/** A test with every level filled in. */
function fillLevels(test: DraftV2): Filled<DraftV2> {
  return {
    ...test,
    parts: test.parts.map((p) =>
      p.kind === 'gated' || p.kind === 'rater-form'
        ? { ...p, parts: p.parts.map((n) => fillSimple(n, p.level)) }
        : fillSimple(p, p.level),
    ),
  } as Filled<DraftV2>;
}

/** Any v2 test's definition, as the seed directory holds it (`instruments/<key>.json` with `"schema": 2`). */
export const instrumentV2Schema = v2Fields.superRefine(testProblems).transform(fillLevels);

/** A v2 test, its scoring key included and every default and level filled in: what the database stores. */
export type InstrumentV2 = z.output<typeof instrumentV2Schema>;

/** One part of a v2 test. */
export type Part = InstrumentV2['parts'][number];

/** A part that isn't a gated section or a rater form, as gated sections and rater forms hold them. */
export type SimplePart = Exclude<Part, { kind: 'gated' | 'rater-form' }>;

/** What checking a v2 definition found: the test with its defaults, or each problem as `path: message`. */
export type InstrumentV2Check = { ok: true; instrument: InstrumentV2 } | { ok: false; problems: string[] };

/** Checks a v2 test's definition against the contract (#616), filling in its defaults and levels. */
export function parseInstrumentV2(json: unknown): InstrumentV2Check {
  const result = instrumentV2Schema.safeParse(json);
  return result.success ? { ok: true, instrument: result.data } : { ok: false, problems: issueLines(result.error) };
}

/** Whether a definition says which contract it is written in (`"schema"`): it is then checked as a v2 test. */
export function isV2Definition(json: unknown): boolean {
  return typeof json === 'object' && json !== null && !Array.isArray(json) && 'schema' in json;
}

/** Any instrument: one of the four tests of the first brand book, or one of the five tests. */
export type AnyInstrument = Instrument | InstrumentV2;

/** What checking any definition found. */
export type AnyInstrumentCheck = { ok: true; instrument: AnyInstrument } | { ok: false; problems: string[] };

/**
 * Checks a definition with the contract it names: v2 when it has a `schema` field, the first contract (`instrument.ts`)
 * otherwise. The seed tool checks every instrument with it.
 */
export function parseAnyInstrument(json: unknown): AnyInstrumentCheck {
  return isV2Definition(json) ? parseInstrumentV2(json) : parseInstrument(json);
}

/** Whether an instrument is written in contract v2. */
export function isInstrumentV2(instrument: AnyInstrument): instrument is InstrumentV2 {
  return 'schema' in instrument;
}

// ── The levels ────────────────────────────────────────────────────────────────────────────────────
/** Whether something at `own` is asked at `level`: advanced asks everything, basic only what is basic. */
function askedAt(own: Level, level: Level): boolean {
  return level === 'advanced' || own === 'basic';
}

/** The keys a person answers in one simple part at `level`, in order. */
function simpleKeys(p: SimplePart, level: Level): string[] {
  const keyed = (list: readonly { key: string; level: Level }[]) =>
    list.filter((entry) => askedAt(entry.level, level)).map((entry) => entry.key);
  switch (p.kind) {
    case 'likert':
    case 'choice':
    case 'sliders':
    case 'written':
      return keyed(p.items);
    case 'forced-choice':
      return keyed(p.blocks);
    case 'cards': {
      const cards = keyed(p.cards);
      const ranks = p.rank && (level === 'advanced' || p.rank.basic !== undefined);
      return ranks && cards.length ? [...cards, p.key] : cards;
    }
  }
}

/**
 * Every key a person's answers are kept under at `level`, in the order they are asked: a Likert, choice, slider or
 * written item's key, a forced-choice block's, a card's (its pile) and a cards part's own (its ranking), and for a
 * gated section its own key (the opt-in), its mood check before, its parts', and its mood check after. A rater form is
 * answered by others (#619), so none of its keys are here. The basic level's keys are always among the advanced
 * level's, in the same order: moving up asks only what basic didn't.
 */
export function levelKeys(test: InstrumentV2, level: Level): string[] {
  const keys: string[] = [];
  for (const p of test.parts) {
    if (p.kind === 'rater-form' || !askedAt(p.level, level)) continue;
    if (p.kind === 'gated') {
      keys.push(p.key, p.mood.before.key, ...p.parts.flatMap((n) => simpleKeys(n, level)), p.mood.after.key);
      continue;
    }
    keys.push(...simpleKeys(p, level));
  }
  return keys;
}

/** What moving from basic to advanced asks: the advanced level's keys that basic didn't ask, in order. */
export function advancedOnlyKeys(test: InstrumentV2): string[] {
  const basic = new Set(levelKeys(test, 'basic'));
  return levelKeys(test, 'advanced').filter((k) => !basic.has(k));
}

// ── What a person sees ────────────────────────────────────────────────────────────────────────────
/**
 * A simple part as a person taking it sees it: every word, but not what it scores. A Likert item's `dimension`,
 * `reverse` and `tags`, the part's scoring mode, an option's, a statement's, a card's and a pole's dimension and tags,
 * and the piles' points are the scoring key, which stays in the database (ADR-0052). Built field by field, so a field
 * added to the contract later is never shown by accident.
 */
function publicSimple(p: SimplePart) {
  const head = {
    key: p.key,
    level: p.level,
    ...(p.title !== undefined ? { title: p.title } : {}),
    ...(p.intro !== undefined ? { intro: p.intro } : {}),
  };
  switch (p.kind) {
    case 'likert':
      return {
        ...head,
        kind: p.kind,
        ...(p.stem !== undefined ? { stem: p.stem } : {}),
        scale: p.scale,
        ...(p.columns ? { columns: p.columns } : {}),
        ...(p.unknownLabel !== undefined ? { unknownLabel: p.unknownLabel } : {}),
        items: p.items.map((item) => ({
          key: item.key,
          level: item.level,
          text: item.text,
          ...(item.label !== undefined ? { label: item.label } : {}),
        })),
      };
    case 'choice': {
      const options = (list: readonly { key: string; text: string }[]) =>
        list.map((o) => ({ key: o.key, text: o.text }));
      return {
        ...head,
        kind: p.kind,
        ...(p.options ? { options: options(p.options) } : {}),
        items: p.items.map((item) => ({
          key: item.key,
          level: item.level,
          text: item.text,
          ...(item.help !== undefined ? { help: item.help } : {}),
          ...(item.options ? { options: options(item.options) } : {}),
          pick: item.pick,
          required: item.required,
        })),
      };
    }
    case 'forced-choice':
      return {
        ...head,
        kind: p.kind,
        labels: p.labels,
        blocks: p.blocks.map((b) => ({
          key: b.key,
          level: b.level,
          statements: b.statements.map((s) => ({ key: s.key, text: s.text })),
        })),
      };
    case 'cards':
      return {
        ...head,
        kind: p.kind,
        piles: p.piles.map((pl) => ({
          key: pl.key,
          label: pl.label,
          ...(pl.maxShare !== undefined ? { maxShare: pl.maxShare } : {}),
        })),
        cards: p.cards.map((c) => ({
          key: c.key,
          level: c.level,
          name: c.name,
          ...(c.meaning !== undefined ? { meaning: c.meaning } : {}),
        })),
        ...(p.rank ? { rank: p.rank } : {}),
        ...(p.note ? { note: p.note } : {}),
      };
    case 'sliders': {
      const side = (pl: { label: string; meaning?: string | undefined }) => ({
        label: pl.label,
        ...(pl.meaning !== undefined ? { meaning: pl.meaning } : {}),
      });
      return {
        ...head,
        kind: p.kind,
        scale: p.scale,
        ...(p.importance ? { importance: p.importance } : {}),
        items: p.items.map((s) => ({ key: s.key, level: s.level, left: side(s.left), right: side(s.right) })),
      };
    }
    case 'written':
      return {
        ...head,
        kind: p.kind,
        items: p.items.map((item) => ({
          key: item.key,
          level: item.level,
          text: item.text,
          ...(item.help !== undefined ? { help: item.help } : {}),
          lines: item.lines,
          maxLength: item.maxLength,
          skippable: item.skippable,
          private: item.private,
          ...(item.timerMinutes !== undefined ? { timerMinutes: item.timerMinutes } : {}),
        })),
      };
  }
}

/** A simple part as a person taking it sees it. */
export type PublicSimplePart = ReturnType<typeof publicSimple>;

/** A part as a person taking the test sees it. */
export type PublicPart =
  | PublicSimplePart
  | {
      readonly key: string;
      readonly kind: 'gated';
      readonly level: Level;
      readonly title: string;
      readonly intro?: string;
      readonly gate: Extract<Part, { kind: 'gated' }>['gate'];
      readonly minAge: number;
      readonly mood: Extract<Part, { kind: 'gated' }>['mood'];
      readonly parts: readonly PublicSimplePart[];
    }
  | {
      readonly key: string;
      readonly kind: 'rater-form';
      readonly level: Level;
      readonly title: string;
      readonly intro: string;
      readonly raters: Extract<Part, { kind: 'rater-form' }>['raters'];
      readonly parts: readonly PublicSimplePart[];
    };

/** A v2 test as a person taking it sees it: without its scoring key (#617 serves it). */
export interface PublicInstrumentV2 {
  readonly schema: typeof INSTRUMENT_SCHEMA_V2;
  readonly key: string;
  readonly version: number;
  readonly title: string;
  readonly intro: string;
  readonly minutes?: { basic: number; advanced: number };
  readonly attribution?: { text: string; urls: readonly string[] };
  readonly references: readonly { cite: string; url: string }[];
  readonly domains: readonly { key: string; name: string; description: string }[];
  readonly dimensions: readonly { key: string; name: string; description: string; domain?: string }[];
  readonly parts: readonly PublicPart[];
}

/**
 * The v2 test without its scoring key, built field by field (see `publicSimple`). Its credit and its references are
 * shown; its norms are not: the server scores against them (#618), as it scores everything else.
 */
export function publicInstrumentV2(test: InstrumentV2): PublicInstrumentV2 {
  return {
    schema: INSTRUMENT_SCHEMA_V2,
    key: test.key,
    version: test.version,
    title: test.title,
    intro: test.intro,
    ...(test.minutes ? { minutes: { basic: test.minutes.basic, advanced: test.minutes.advanced } } : {}),
    ...(test.attribution ? { attribution: { text: test.attribution.text, urls: [...test.attribution.urls] } } : {}),
    references: test.references.map((r) => ({ cite: r.cite, url: r.url })),
    domains: (test.domains ?? []).map((d) => ({ key: d.key, name: d.name, description: d.description })),
    dimensions: test.dimensions.map((d) => ({
      key: d.key,
      name: d.name,
      description: d.description,
      ...(d.domain !== undefined ? { domain: d.domain } : {}),
    })),
    parts: test.parts.map((p): PublicPart => {
      if (p.kind === 'gated')
        return {
          key: p.key,
          kind: p.kind,
          level: p.level,
          title: p.title,
          ...(p.intro !== undefined ? { intro: p.intro } : {}),
          gate: p.gate,
          minAge: p.minAge,
          mood: p.mood,
          parts: p.parts.map(publicSimple),
        };
      if (p.kind === 'rater-form')
        return {
          key: p.key,
          kind: p.kind,
          level: p.level,
          title: p.title,
          intro: p.intro,
          raters: p.raters,
          parts: p.parts.map(publicSimple),
        };
      return publicSimple(p);
    }),
  };
}
