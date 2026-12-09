// What a v2 test page sends to save answers (#617): one test, the person's take of it, and some of its answers, each
// a value or `null` to clear it. Read from an untrusted request, so it is checked here for its shape and size before
// anything else: a value is small JSON (at most three levels deep, short strings, short lists, keys like the
// contract's); the server then checks each answer against its question (answers-v2.ts), and the database's trigger
// once more. A score never rides along: the write is strict, and no answer is a score. Pure.
import { z } from 'zod';
import type { JsonValue } from './answers-v2';
import { MAX_ANSWERS_PER_WRITE, SESSION_ID_PATTERN } from './answer-write';
import { INSTRUMENT_KEY_PATTERN, ITEM_KEY_PATTERN } from './instrument';
import { V2_LIMITS } from './instrument-v2';
import { charCount } from './text';

/** Where a v2 test page posts answers, and its last ones as it closes. */
export const ANSWERS_V2_API_PATH = '/api/brand/v2/answers';

/** Answers to save, by key: a value, or `null` to clear one. */
export type AnswerChangesV2 = Readonly<Record<string, JsonValue | null>>;

/** One write: a test, the person's take of it, and the answers to save in it. */
export interface AnswerWriteV2 {
  /** The test's key: the take is read through it (`brand_my_test_v2`), and must be the person's latest. */
  readonly test: string;
  readonly sessionId: string;
  readonly answers: AnswerChangesV2;
}

/** The deepest an answer's JSON goes: a ranking's notes are `{ notes: { card: text } }`. */
const MAX_DEPTH = 3;
/** The most entries a list or an object in an answer holds: the most cards a part ranks or options it offers. */
const MAX_ENTRIES = V2_LIMITS.options;

/** A key inside an answer: a contract key (a column, a card) or a field (`optIn`, `importance`). */
const INNER_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;

/** A short JSON value within the limits above. */
function bounded(depth: number): z.ZodType<JsonValue> {
  const leaf = z.union([
    z.string().refine((text) => charCount(text) <= V2_LIMITS.writtenLength),
    z.number().min(-1_000_000).max(1_000_000),
    z.boolean(),
  ]);
  if (depth >= MAX_DEPTH) return leaf;
  const inner = z.lazy(() => bounded(depth + 1));
  return z.union([
    leaf,
    z.array(inner).max(MAX_ENTRIES),
    z.record(z.string().regex(INNER_KEY), inner).refine((value) => Object.keys(value).length <= MAX_ENTRIES),
  ]);
}

const writeSchema = z.strictObject({
  test: z.string().regex(INSTRUMENT_KEY_PATTERN),
  sessionId: z.string().regex(SESSION_ID_PATTERN),
  answers: z.record(z.string().regex(ITEM_KEY_PATTERN), z.union([bounded(1), z.null()])).refine((answers) => {
    const count = Object.keys(answers).length;
    return count > 0 && count <= MAX_ANSWERS_PER_WRITE;
  }),
});

/** Checks a parsed request body: the write, or null when it isn't one (a field missing, extra, too long, too deep). */
export function parseAnswerWriteV2(json: unknown): AnswerWriteV2 | null {
  const result = writeSchema.safeParse(json);
  return result.success ? result.data : null;
}
