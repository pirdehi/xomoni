// Tests v2's results as the website reads them (#621, ADR-0062): a finished take with its test's full definition, as
// the database gives it for results, and the typed result per test that the adapter (`application/score-v2.ts`)
// makes of it with #618's scorers, which the report (`report-v2.ts`) and the brand AI's input read; and the check of
// the database's JSON before anything reads it. Pure.
import { z } from 'zod';
import type { AnswersV2, JsonValue } from './answers-v2';
import { type InstrumentV2, type Level, type TestKey, parseInstrumentV2 } from './instrument-v2';
import type { RaterRound, RatersRelease } from './raters-release';
import type { ArchetypeIncomplete, ArchetypeResult } from './scoring-v2/archetype';
import type { CareerMatches } from './scoring-v2/careers';
import type { EquityScore, SelfResult } from './scoring-v2/perception';
import type { PersonalityResult } from './scoring-v2/personality';
import type { InterestsResult, ScoreIncomplete, StrengthsResult } from './scoring-v2/strengths';
import type {
  LifestyleProfile,
  MeaningResult,
  UnlivedLifeResult,
  ValuesIncomplete,
  ValuesResult,
} from './scoring-v2/values';

/** A take whose level is finished, as the database gives it for results (`brand_result_input_v2`). */
export interface ResultInputV2 {
  readonly sessionId: string;
  /** The level finished: the take's own when it is finished, basic while it goes on at advanced. */
  readonly level: Level;
  readonly completedAt: string | null;
  /** The version the take is of, with its scoring key, norms and report key. */
  readonly instrument: InstrumentV2;
  readonly answers: AnswersV2;
}

/** What the person chose for the results: the norm group to compare with, and their raters' round (perception). */
export interface ScoreOptionsV2 {
  /** One of the test's norm groups (sex and age band); anything else compares with everyone. */
  readonly group?: string | null;
  /** The raters' round (#619): shown only once it is closed with enough answers (`releaseRaters`). */
  readonly raters?: RaterRound;
}

/** A test's sources, as its results page lists them: its references and the credit for items not its own. */
export interface ResultSources {
  readonly references: readonly { readonly cite: string; readonly url: string }[];
  readonly attribution?: { readonly text: string; readonly urls: readonly string[] };
}

/** A written answer the person didn't keep private, with its prompt: the only words of theirs a report quotes. */
export interface SharedWords {
  readonly key: string;
  readonly prompt: string;
  readonly text: string;
}

/** The norm comparison a personality result was scored with. */
export interface NormUse {
  readonly sampleSize: number;
  /** The group compared with, or `null` for everyone. */
  readonly group: { readonly key: string; readonly label: string } | null;
  /** The groups a person may pick from. */
  readonly groups: readonly { readonly key: string; readonly label: string }[];
}

/** The personality test's result. */
export interface PersonalityOutcome {
  readonly test: 'personality';
  readonly result: PersonalityResult;
  readonly norms: NormUse | null;
}

/** The values test's result: values and cards, meaning, lifestyle and the unlived life (advanced). */
export interface ValuesOutcome {
  readonly test: 'values-why';
  readonly values: ValuesResult | ValuesIncomplete;
  readonly meaning: MeaningResult | null;
  readonly lifestyle: LifestyleProfile | null;
  /** `null` unless the person opted in to the section and rated its domains. */
  readonly unlived: UnlivedLifeResult | null;
  readonly words: readonly SharedWords[];
}

/** The strengths and careers test's result. */
export interface StrengthsOutcome {
  readonly test: 'strengths-career';
  readonly strengths: StrengthsResult | ScoreIncomplete;
  /** `null` when the test names no interest letters. */
  readonly interests: InterestsResult | ScoreIncomplete | null;
  /** `null` without a career map, or until strengths and interests are both scored. */
  readonly careers: CareerMatches | null;
  /** Each matched career's title, by key. */
  readonly careerTitles: Readonly<Record<string, string>>;
}

/** The archetype test's result. */
export interface ArchetypeOutcome {
  readonly test: 'archetype-shadow';
  readonly archetypes: ArchetypeResult | ArchetypeIncomplete;
  /** Whether the person opted in to the reflection (advanced): only then is it read. */
  readonly reflected: boolean;
}

/** The perception test's result: the person's own view, the equity bars (advanced), and the raters' view when shown. */
export interface PerceptionOutcome {
  readonly test: 'brand-perception';
  readonly self: SelfResult;
  readonly equity: readonly EquityScore[] | null;
  readonly raters: RatersRelease;
  readonly words: readonly SharedWords[];
}

/** One test's result, by test. */
export type TestOutcome = PersonalityOutcome | ValuesOutcome | StrengthsOutcome | ArchetypeOutcome | PerceptionOutcome;

/** A take's result: which take, at which level, and the test's own outcome. */
export interface TestResultV2 {
  readonly test: TestKey;
  readonly sessionId: string;
  readonly level: Level;
  readonly completedAt: string | null;
  readonly outcome: TestOutcome;
}

const json: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(json), z.record(z.string(), json)]),
);

const resultRow = z.object({
  session_id: z.string(),
  level: z.enum(['basic', 'advanced']),
  completed_at: z.string().nullable(),
  definition: z.unknown(),
  answers: z.record(z.string(), json),
});

/** Why `brand_result_input_v2`'s JSON couldn't be read: its shape, or a definition the contract refuses. */
export class ResultInputError extends Error {
  constructor(detail: string) {
    super(`brand_result_input_v2 is not in the expected shape: ${detail}`);
    this.name = 'ResultInputError';
  }
}

/**
 * `brand_result_input_v2(key)`'s JSON, checked: the take, its level, and its test's definition checked again against
 * the contract (so the scorers only read what it allows); null when the person has no finished level of the test.
 * Throws a {@link ResultInputError} otherwise.
 */
export function parseResultInputV2(value: unknown): ResultInputV2 | null {
  if (value === null || value === undefined) return null;
  const row = resultRow.safeParse(value);
  if (!row.success) throw new ResultInputError(row.error.issues.map((issue) => issue.message).join('; '));
  const definition = parseInstrumentV2(row.data.definition);
  if (!definition.ok) throw new ResultInputError(definition.problems.slice(0, 3).join('; '));
  return {
    sessionId: row.data.session_id,
    level: row.data.level,
    completedAt: row.data.completed_at,
    instrument: definition.instrument,
    answers: row.data.answers,
  };
}
