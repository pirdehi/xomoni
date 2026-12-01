// A test as a person takes it (#541): the active tests (`brand_active_instruments`), one session of a test with the
// instrument as they see it, their answers and, once finished, the scores the database computed
// (`brand_test_session`). Read from the database as JSON and checked here, so the pages only ever get these shapes.
// The scores always come from the database, never from the browser (ADR-0052). Pure.
import { z } from 'zod';
import type { AnswerValue, Answers } from './answers';
import { type InstrumentKind, type PublicInstrument, QUESTION_TYPES } from './instrument';
import type { LikertScores, TestScores } from './scoring';

/** A test session in progress, or finished and scored. */
export type SessionStatus = 'in_progress' | 'completed';

/** One active test, as the tests' overview lists it: without its items, only how many it has. */
export interface ActiveInstrument {
  readonly key: string;
  readonly version: number;
  readonly kind: InstrumentKind;
  readonly title: string;
  readonly intro: string;
  /** How many items it has. */
  readonly items: number;
}

/** One take of a test, as `brand_test_session(id)` returns it to the person who took it. */
export interface TestSession {
  readonly id: string;
  readonly status: SessionStatus;
  readonly startedAt: string;
  readonly completedAt: string | null;
  /** The version they took, without its scoring key. */
  readonly instrument: PublicInstrument;
  /** Their answers so far, by item key. */
  readonly answers: Answers;
  /** The database's scores once finished (`{}` for a questionnaire), else null. */
  readonly scores: TestScores | null;
}

const scale = z.object({ min: z.number().int(), max: z.number().int(), labels: z.array(z.string()) });

const publicLikert = z.object({
  key: z.string(),
  version: z.number().int(),
  kind: z.literal('likert'),
  title: z.string(),
  intro: z.string(),
  scale,
  dimensions: z.array(z.object({ key: z.string(), name: z.string(), description: z.string() })),
  items: z.array(z.object({ key: z.string(), text: z.string() })),
});

const publicQuestionnaire = z.object({
  key: z.string(),
  version: z.number().int(),
  kind: z.literal('questionnaire'),
  title: z.string(),
  intro: z.string(),
  items: z.array(
    z.object({
      key: z.string(),
      text: z.string(),
      type: z.enum(QUESTION_TYPES),
      required: z.boolean().default(true),
      options: z.array(z.string()).optional(),
      maxLength: z.number().int().optional(),
    }),
  ),
});

const publicInstrumentSchema = z.discriminatedUnion('kind', [publicLikert, publicQuestionnaire]);

const answerValue: z.ZodType<AnswerValue> = z.union([z.number(), z.string(), z.array(z.string())]);

const likertScores = z.object({
  dimensions: z.record(z.string(), z.number()),
  primary: z.string().optional(),
  secondary: z.string().optional(),
});

/** A finished test's scores: a Likert test's dimensions, or `{}` for a questionnaire. */
const scoresSchema: z.ZodType<TestScores> = z.union([likertScores, z.object({}).strict()]);

const sessionSchema = z.object({
  id: z.string(),
  status: z.enum(['in_progress', 'completed']),
  started_at: z.string(),
  completed_at: z.string().nullable(),
  instrument: publicInstrumentSchema,
  answers: z.record(z.string(), answerValue),
  scores: scoresSchema.nullable(),
});

const activeSchema = z.array(
  z.object({
    key: z.string(),
    version: z.number().int(),
    kind: z.enum(['likert', 'questionnaire']),
    title: z.string(),
    intro: z.string(),
    items: z.number().int(),
  }),
);

/** The JSON wasn't in the shape the database's function returns: the website and the database disagree. */
export class ShapeError extends Error {
  constructor(what: string, error: z.ZodError) {
    super(`${what} is not in the expected shape: ${error.issues.map((issue) => issue.message).join('; ')}`);
    this.name = 'ShapeError';
  }
}

/** One session from `brand_test_session(id)`'s JSON; null when the function found none for the caller. Throws a {@link ShapeError} otherwise. */
export function parseTestSession(json: unknown): TestSession | null {
  if (json === null || json === undefined) return null;
  const result = sessionSchema.safeParse(json);
  if (!result.success) throw new ShapeError('brand_test_session', result.error);
  const data = result.data;
  return {
    id: data.id,
    status: data.status,
    startedAt: data.started_at,
    completedAt: data.completed_at,
    instrument: data.instrument,
    answers: data.answers,
    scores: data.scores,
  };
}

/** The active tests, in the order they are taken, from `brand_active_instruments()`'s JSON. Throws a {@link ShapeError}. */
export function parseActiveInstruments(json: unknown): ActiveInstrument[] {
  const result = activeSchema.safeParse(json ?? []);
  if (!result.success) throw new ShapeError('brand_active_instruments', result.error);
  return result.data;
}

/** A finished test's scores as stored in `brand_test_results.scores`. Throws a {@link ShapeError}. */
export function parseScores(json: unknown): TestScores {
  const result = scoresSchema.safeParse(json);
  if (!result.success) throw new ShapeError('brand_test_results.scores', result.error);
  return result.data;
}

/** Whether `scores` are a Likert test's, with dimensions (a questionnaire's are `{}`). */
export function isLikertScores(scores: TestScores | null): scores is LikertScores {
  return scores !== null && 'dimensions' in scores;
}
