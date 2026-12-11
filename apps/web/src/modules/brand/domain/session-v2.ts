// The five tests as a person takes them (#617): the active ones (`brand_tests_v2()`), and one test with the person's
// latest take of it (`brand_my_test_v2(key)`): the version they take, without its scoring key or norms, with its
// references and credit, and their take's level, state and answers. Read from the database as JSON and checked here,
// so the pages only ever get these shapes. Pure.
import { z } from 'zod';
import { type AnswersV2, type JsonValue, type LevelProgress, progressV2 } from './answers-v2';
import type { Level, PublicInstrumentV2 } from './instrument-v2';
import { ShapeError } from './session';

/**
 * Whether a person may take the advanced level (#620): bought and valid, bought and past its six months, or neither.
 * Only `active` opens it.
 */
export type AdvancedAccess = 'none' | 'active' | 'expired';

/** One of the active v2 tests, as the overview lists it: without its parts. */
export interface TestV2Listing {
  readonly key: string;
  readonly version: number;
  readonly title: string;
  readonly intro: string;
  readonly minutes?: { readonly basic: number; readonly advanced: number };
  /** How many questions each level asks. */
  readonly questions: { readonly basic: number; readonly advanced: number };
}

/** A person's take of a v2 test. */
export interface TakeV2 {
  readonly id: string;
  readonly status: 'in_progress' | 'completed';
  readonly level: Level;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly answers: AnswersV2;
}

/** One v2 test with the person's latest take of it, or none yet. */
export interface MyTestV2 {
  readonly instrument: PublicInstrumentV2;
  readonly take: TakeV2 | null;
}

const level = z.enum(['basic', 'advanced']);
const anchor = z.object({ point: z.number().int(), label: z.string() });
const scale = z.object({
  min: z.number().int(),
  max: z.number().int(),
  labels: z.array(z.string()).optional(),
  anchors: z.array(anchor).optional(),
});
const head = { key: z.string(), level, title: z.string().optional(), intro: z.string().optional() };
const option = z.object({ key: z.string(), text: z.string() });

const likert = z.object({
  ...head,
  kind: z.literal('likert'),
  stem: z.string().optional(),
  scale,
  columns: z.array(z.object({ key: z.string(), label: z.string(), anchors: z.array(anchor).optional() })).optional(),
  unknownLabel: z.string().optional(),
  items: z.array(z.object({ key: z.string(), level, text: z.string(), label: z.string().optional() })),
});

const choice = z.object({
  ...head,
  kind: z.literal('choice'),
  options: z.array(option).optional(),
  items: z.array(
    z.object({
      key: z.string(),
      level,
      text: z.string(),
      help: z.string().optional(),
      options: z.array(option).optional(),
      pick: z.object({ min: z.number().int(), max: z.number().int() }),
      required: z.boolean(),
    }),
  ),
});

const forcedChoice = z.object({
  ...head,
  kind: z.literal('forced-choice'),
  labels: z.object({ most: z.string(), least: z.string() }),
  blocks: z.array(z.object({ key: z.string(), level, statements: z.array(option) })),
});

const cards = z.object({
  ...head,
  kind: z.literal('cards'),
  piles: z.array(z.object({ key: z.string(), label: z.string(), maxShare: z.number().optional() })),
  cards: z.array(z.object({ key: z.string(), level, name: z.string(), meaning: z.string().optional() })),
  rank: z
    .object({ from: z.array(z.string()), basic: z.number().int().optional(), advanced: z.number().int() })
    .optional(),
  note: z.object({ level, prompt: z.string(), maxLength: z.number().int() }).optional(),
});

const pole = z.object({ label: z.string(), meaning: z.string().optional() });
const sliders = z.object({
  ...head,
  kind: z.literal('sliders'),
  scale,
  importance: z.object({ max: z.number().int(), label: z.string() }).optional(),
  items: z.array(z.object({ key: z.string(), level, left: pole, right: pole })),
});

const written = z.object({
  ...head,
  kind: z.literal('written'),
  items: z.array(
    z.object({
      key: z.string(),
      level,
      text: z.string(),
      help: z.string().optional(),
      lines: z.enum(['one', 'many']),
      maxLength: z.number().int(),
      skippable: z.boolean(),
      private: z.boolean(),
      timerMinutes: z.number().int().optional(),
    }),
  ),
});

const simple = z.discriminatedUnion('kind', [likert, choice, forcedChoice, cards, sliders, written]);

const gated = z.object({
  key: z.string(),
  kind: z.literal('gated'),
  level,
  title: z.string(),
  intro: z.string().optional(),
  gate: z.object({
    text: z.string(),
    confirm: z.array(z.object({ key: z.string(), text: z.string() })),
    decline: z.string().optional(),
  }),
  minAge: z.number().int(),
  mood: z.object({
    scale,
    before: z.object({ key: z.string(), text: z.string() }),
    after: z.object({ key: z.string(), text: z.string() }),
    lowAt: z.number().int(),
  }),
  parts: z.array(simple),
});

const raterForm = z.object({
  key: z.string(),
  kind: z.literal('rater-form'),
  level,
  title: z.string(),
  intro: z.string(),
  raters: z.object({ min: z.number().int(), max: z.number().int(), showAfter: z.number().int() }),
  parts: z.array(simple),
});

const instrument = z.object({
  schema: z.literal(2),
  key: z.string(),
  version: z.number().int(),
  title: z.string(),
  intro: z.string(),
  minutes: z.object({ basic: z.number().int(), advanced: z.number().int() }).optional(),
  attribution: z.object({ text: z.string(), urls: z.array(z.string()) }).optional(),
  references: z.array(z.object({ cite: z.string(), url: z.string() })),
  domains: z.array(z.object({ key: z.string(), name: z.string(), description: z.string() })),
  dimensions: z.array(
    z.object({ key: z.string(), name: z.string(), description: z.string(), domain: z.string().optional() }),
  ),
  parts: z.array(z.union([simple, gated, raterForm])),
});

const json: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(json), z.record(z.string(), json)]),
);

const take = z.object({
  id: z.string(),
  status: z.enum(['in_progress', 'completed']),
  level,
  started_at: z.string(),
  completed_at: z.string().nullable(),
  answers: z.record(z.string(), json),
});

const myTest = z.object({ instrument, session: take.nullable() });

const listing = z.array(
  z.object({
    key: z.string(),
    version: z.number().int(),
    title: z.string(),
    intro: z.string(),
    minutes: z.object({ basic: z.number().int(), advanced: z.number().int() }).optional(),
    questions: z.object({ basic: z.number().int(), advanced: z.number().int() }),
  }),
);

/** The public instrument as checked, as the contract's own type. */
const asPublic = (value: z.output<typeof instrument>): PublicInstrumentV2 => value;

/** A test as a person sees it, from JSON (the database's, or a page's sample); throws a {@link ShapeError}. */
export function parsePublicInstrumentV2(value: unknown): PublicInstrumentV2 {
  const result = instrument.safeParse(value);
  if (!result.success) throw new ShapeError('a v2 test', result.error);
  return asPublic(result.data);
}

/** `brand_tests_v2()`'s JSON. Throws a {@link ShapeError}. */
export function parseTestsV2(value: unknown): TestV2Listing[] {
  const result = listing.safeParse(value ?? []);
  if (!result.success) throw new ShapeError('brand_tests_v2', result.error);
  return result.data;
}

/** `brand_my_test_v2(key)`'s JSON; null when there is no such test. Throws a {@link ShapeError}. */
export function parseMyTestV2(value: unknown): MyTestV2 | null {
  if (value === null || value === undefined) return null;
  const result = myTest.safeParse(value);
  if (!result.success) throw new ShapeError('brand_my_test_v2', result.error);
  const { session } = result.data;
  return {
    instrument: asPublic(result.data.instrument),
    take: session
      ? {
          id: session.id,
          status: session.status,
          level: session.level,
          startedAt: session.started_at,
          completedAt: session.completed_at,
          answers: session.answers,
        }
      : null,
  };
}

/** How far a take is at each level; both empty before a take. */
export interface TakeProgress {
  readonly basic: LevelProgress;
  readonly advanced: LevelProgress;
}

/** A test's progress at both levels, from the person's take of it (none yet: nothing answered). */
export function takeProgress(test: MyTestV2): TakeProgress {
  const answers: AnswersV2 = test.take?.answers ?? {};
  return {
    basic: progressV2(test.instrument, 'basic', answers),
    advanced: progressV2(test.instrument, 'advanced', answers),
  };
}
