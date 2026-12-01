// What the test page sends to save answers (#541): one session and some of its answers, each a value or `null` to clear
// it. Read from an untrusted request, so its size is capped before anything else, then checked here for its shape; the
// server checks each answer against its question (answers.ts), and the database's trigger checks it once more. Pure.
import { z } from 'zod';
import type { AnswerValue } from './answers';
import { ITEM_KEY_PATTERN, MAX_ANSWER_LENGTH } from './instrument';
import { charCount } from './text';

/** Where the test page posts answers: the route handler, which also takes the page's last answers as it closes. */
export const ANSWERS_API_PATH = '/api/brand/answers';

/** The largest body read, in bytes: well under the 64 KB a browser lets a page send as it closes (`keepalive`). */
export const MAX_ANSWER_WRITE_BYTES = 48 * 1024;

/** The most answers in one write: a questionnaire's every item at once. */
export const MAX_ANSWERS_PER_WRITE = 100;

/** The most options chosen in one answer, and the longest option, as an instrument allows them. */
const MAX_OPTIONS = 30;
const MAX_OPTION_LENGTH = 200;

/** The largest number a number item may hold. */
const MAX_NUMBER = 1_000_000_000;

/** A session's id: a UUID, as `brand_test_sessions.id` is. */
export const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether `value` can be a session's id. */
export function isSessionId(value: unknown): value is string {
  return typeof value === 'string' && SESSION_ID_PATTERN.test(value);
}

/** Answers to save, by item key: a value, or `null` to clear an answer (a text emptied, every option unticked). */
export type AnswerChanges = Readonly<Record<string, AnswerValue | null>>;

/** One write: a session and the answers to save in it. */
export interface AnswerWrite {
  readonly sessionId: string;
  readonly answers: AnswerChanges;
}

const value = z.union([
  z.number().min(-MAX_NUMBER).max(MAX_NUMBER),
  z.string().refine((text) => charCount(text) <= MAX_ANSWER_LENGTH),
  z
    .array(z.string().refine((text) => charCount(text) <= MAX_OPTION_LENGTH))
    .max(MAX_OPTIONS)
    .readonly(),
  z.null(),
]);

const writeSchema = z.strictObject({
  sessionId: z.string().regex(SESSION_ID_PATTERN),
  answers: z.record(z.string().regex(ITEM_KEY_PATTERN), value).refine((answers) => {
    const count = Object.keys(answers).length;
    return count > 0 && count <= MAX_ANSWERS_PER_WRITE;
  }),
});

/** Checks a parsed request body: the write, or null when it isn't one (any field missing, extra, too long or too many). */
export function parseAnswerWrite(json: unknown): AnswerWrite | null {
  const result = writeSchema.safeParse(json);
  return result.success ? result.data : null;
}
