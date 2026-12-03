// The brand book's tests (#539): an instrument is a Likert inventory (the archetypes, IPIP-50's Big Five,
// the values exercise), scored by dimension, or a questionnaire (the professional one), whose answers are only
// stored. Instruments are private content, seeded into the database from a private repository (ADR-0051); this is the
// shape every one of them must have, checked by the seed tool before anything is written. Psychometrics here are
// non-clinical insight, never a diagnosis (ADR-0052). Pure.
import { z } from 'zod';
import { issueLines, plainText } from './text';

/** An instrument's key (`archetypes`, `big-five`), as the database's check has it. */
export const INSTRUMENT_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** An item's or a dimension's key (`a01`, `sage`), as the database's check has it. */
export const ITEM_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/** The four tests of the brand book, in the order a person takes them. */
export const INSTRUMENT_KEYS = ['archetypes', 'big-five', 'values', 'professional'] as const;

/** One of the four tests. */
export type InstrumentKey = (typeof INSTRUMENT_KEYS)[number];

/** How an instrument is answered and scored: on a scale, by dimension, or as a questionnaire with no score. */
export type InstrumentKind = 'likert' | 'questionnaire';

/** The kind each of the four tests must have. */
export const INSTRUMENT_KINDS: Readonly<Record<InstrumentKey, InstrumentKind>> = {
  archetypes: 'likert',
  'big-five': 'likert',
  values: 'likert',
  professional: 'questionnaire',
};

/** The one instrument whose two highest dimensions are the person's primary and secondary archetype. */
export const ARCHETYPES_KEY: InstrumentKey = 'archetypes';

/** The types of a questionnaire's item. */
export const QUESTION_TYPES = ['text', 'longtext', 'choice', 'multichoice', 'number'] as const;

/** The type of a questionnaire's item: one line, a paragraph, one option, several options, or a number. */
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** The longest answer, in characters, to a text item that names no `maxLength`, by type. */
export const DEFAULT_MAX_LENGTH: Readonly<Record<'text' | 'longtext', number>> = { text: 500, longtext: 4000 };

/** The longest `maxLength` an item may ask for. */
export const MAX_ANSWER_LENGTH = 4000;

const instrumentKey = z
  .string()
  .regex(INSTRUMENT_KEY_PATTERN, 'Use 1 to 40 of a-z, 0-9 and -, starting with a letter or digit.');
const itemKey = z
  .string()
  .regex(ITEM_KEY_PATTERN, 'Use 1 to 40 of a-z, 0-9, _ and -, starting with a letter or digit.');

const scale = z
  .strictObject({
    min: z.int().min(0).max(10),
    max: z.int().min(1).max(10),
    labels: z.array(plainText(60)),
  })
  .superRefine((value, ctx) => {
    if (value.max <= value.min) ctx.addIssue({ code: 'custom', message: 'max must be above min.', path: ['max'] });
    else if (value.labels.length !== value.max - value.min + 1)
      ctx.addIssue({ code: 'custom', message: 'One label for each point of the scale.', path: ['labels'] });
  });

const dimension = z.strictObject({
  key: itemKey,
  name: plainText(100),
  description: plainText(2000),
});

const likertItem = z.strictObject({
  key: itemKey,
  text: plainText(1000),
  dimension: itemKey,
  reverse: z.boolean().default(false),
});

const question = z
  .strictObject({
    key: itemKey,
    text: plainText(1000),
    type: z.enum(QUESTION_TYPES),
    options: z.array(plainText(200)).min(2).max(30).optional(),
    required: z.boolean().default(true),
    maxLength: z.int().min(1).max(MAX_ANSWER_LENGTH).optional(),
  })
  .superRefine((item, ctx) => {
    const choosing = item.type === 'choice' || item.type === 'multichoice';
    if (choosing && !item.options)
      ctx.addIssue({ code: 'custom', message: 'A choice needs its options.', path: ['options'] });
    if (!choosing && item.options)
      ctx.addIssue({ code: 'custom', message: 'Only a choice has options.', path: ['options'] });
    if (item.options && new Set(item.options).size !== item.options.length)
      ctx.addIssue({ code: 'custom', message: 'Each option once.', path: ['options'] });
    if (item.maxLength !== undefined && item.type !== 'text' && item.type !== 'longtext')
      ctx.addIssue({ code: 'custom', message: 'Only a text item has a maxLength.', path: ['maxLength'] });
  })
  .transform((item) =>
    item.type === 'text' || item.type === 'longtext'
      ? { ...item, maxLength: item.maxLength ?? DEFAULT_MAX_LENGTH[item.type] }
      : item,
  );

const header = {
  key: instrumentKey,
  version: z.int().min(1).max(1_000_000),
  title: plainText(200),
  intro: plainText(4000),
};

/** Keys that must be unique within a list, reported at the second one. */
function uniqueKeys(list: readonly { key: string }[], path: string, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  list.forEach((entry, index) => {
    if (seen.has(entry.key))
      ctx.addIssue({ code: 'custom', message: `The key "${entry.key}" is used twice.`, path: [path, index, 'key'] });
    seen.add(entry.key);
  });
}

const likert = z
  .strictObject({
    ...header,
    kind: z.literal('likert'),
    scale,
    dimensions: z.array(dimension).min(1).max(50),
    items: z.array(likertItem).min(1).max(300),
  })
  .superRefine((value, ctx) => {
    uniqueKeys(value.dimensions, 'dimensions', ctx);
    uniqueKeys(value.items, 'items', ctx);
    const keys = new Set(value.dimensions.map((d) => d.key));
    value.items.forEach((item, index) => {
      if (!keys.has(item.dimension))
        ctx.addIssue({
          code: 'custom',
          message: `No dimension "${item.dimension}".`,
          path: ['items', index, 'dimension'],
        });
    });
    const measured = new Set(value.items.map((item) => item.dimension));
    value.dimensions.forEach((d, index) => {
      if (!measured.has(d.key))
        ctx.addIssue({ code: 'custom', message: `No item measures "${d.key}".`, path: ['dimensions', index] });
    });
  });

const questionnaire = z
  .strictObject({
    ...header,
    kind: z.literal('questionnaire'),
    items: z.array(question).min(1).max(100),
  })
  .superRefine((value, ctx) => uniqueKeys(value.items, 'items', ctx));

/** Any instrument's definition, as the seed directory holds it (`instruments/<key>.json`). */
export const instrumentSchema = z.discriminatedUnion('kind', [likert, questionnaire]);

/** A Likert inventory, with its defaults filled in (`reverse` false). */
export type LikertInstrument = z.output<typeof likert>;

/** A questionnaire, with its defaults filled in (`required` true, a text item's `maxLength`). */
export type Questionnaire = z.output<typeof questionnaire>;

/** One of a questionnaire's items, with its defaults filled in. */
export type Question = Questionnaire['items'][number];

/** An instrument's whole definition, its scoring key included: what the database stores. */
export type Instrument = LikertInstrument | Questionnaire;

/** What checking a definition found: the instrument with its defaults, or each problem as `path: message`. */
export type InstrumentCheck = { ok: true; instrument: Instrument } | { ok: false; problems: string[] };

/** Checks an instrument's definition against the brand book's contract (#539), filling in its defaults. */
export function parseInstrument(json: unknown): InstrumentCheck {
  const result = instrumentSchema.safeParse(json);
  return result.success ? { ok: true, instrument: result.data } : { ok: false, problems: issueLines(result.error) };
}

/** What a person taking a Likert test sees of it: every item's words, but not which dimension it scores or how. */
export interface PublicLikert {
  readonly key: string;
  readonly version: number;
  readonly kind: 'likert';
  readonly title: string;
  readonly intro: string;
  readonly scale: LikertInstrument['scale'];
  readonly dimensions: readonly { key: string; name: string; description: string }[];
  readonly items: readonly { key: string; text: string }[];
}

/** What a person sees of a questionnaire: all of it, since it has no scoring key. */
export interface PublicQuestionnaire {
  readonly key: string;
  readonly version: number;
  readonly kind: 'questionnaire';
  readonly title: string;
  readonly intro: string;
  readonly items: readonly Question[];
}

/** A test as a person taking it sees it: a Likert test without its scoring key, or a questionnaire. */
export type PublicInstrument = PublicLikert | PublicQuestionnaire;

/**
 * The instrument without its hidden fields, as `brand_instrument(key)` returns it: a Likert item's `dimension` and
 * `reverse` are the scoring key, which stays in the database, so nobody can steer a result by reading it. Built field
 * by field, so a field added to a definition later is never shown by accident.
 */
export function publicInstrument(instrument: Instrument): PublicInstrument {
  const { key, version, title, intro } = instrument;
  if (instrument.kind === 'questionnaire')
    return {
      key,
      version,
      kind: 'questionnaire',
      title,
      intro,
      items: instrument.items.map((item) => ({
        key: item.key,
        text: item.text,
        type: item.type,
        required: item.required,
        ...(item.options ? { options: [...item.options] } : {}),
        ...(item.maxLength !== undefined ? { maxLength: item.maxLength } : {}),
      })),
    };
  return {
    key,
    version,
    kind: 'likert',
    title,
    intro,
    scale: { min: instrument.scale.min, max: instrument.scale.max, labels: [...instrument.scale.labels] },
    dimensions: instrument.dimensions.map((d) => ({ key: d.key, name: d.name, description: d.description })),
    items: instrument.items.map((item) => ({ key: item.key, text: item.text })),
  };
}
