// The form other people answer about a person, by a link, with no account (#619, ADR-0060): its shape, and whether a
// rater's answers fit it. The database checks the same (`brand_valid_rater_form`, `brand_rater_answers_problem` in
// supabase/migrations/*_brand_raters.sql), so a form the seed writes and an answer the page sends are refused the same
// way on both sides. Kept as its own small shape, apart from the instruments' contract (`instrument.ts`), so it can later
// be fed from that contract's `rater-form` part (#616). Its words are Xomoni's own and private (ADR-0051): the tests use
// a synthetic form. Pure.
import { z } from 'zod';
import { charCount, issueLines } from './text';

/** The form's key: the one a person's links are made for (`brand_rater_invite`). */
export const RATER_FORM_KEY = 'perception-rater';

/** Where a form's words name the person: replaced by the name they chose for their raters. */
export const NAME_PLACEHOLDER = '[name]';

/** The most a rater's answers may weigh, as JSON: the database's check on `brand_rater_responses.answers`. */
export const MAX_RATER_ANSWERS_BYTES = 16_000;

const KEY = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/** A string that isn't blank, of 1 to `max` characters (code points, as Postgres counts them). */
const words = (max: number) =>
  z
    .string()
    .refine((text) => /\S/.test(text), { message: 'Write something here.' })
    .refine((text) => charCount(text) <= max, { message: `At most ${max} characters.` });

const key = z.string().regex(KEY, { message: 'A key is lower-case letters, digits, - or _, at most 40.' });

const option = z.object({ key, label: words(200), helper: words(300).optional() }).strict();

/** Options with unique keys, `low` to `high` of them. */
const options = (low: number, high: number) =>
  z
    .array(option)
    .min(low)
    .max(high)
    .refine((list) => new Set(list.map((o) => o.key)).size === list.length, { message: 'Option keys are unique.' });

const point = z.number().int();

const scale = z
  .object({
    min: point.min(0).max(9),
    max: point.min(1).max(10),
    labels: z.array(words(60)).optional(),
    anchors: z.record(z.string().regex(/^\d{1,2}$/), words(60)).optional(),
  })
  .strict()
  .refine((s) => s.min < s.max, { message: 'A scale goes up.' })
  .refine((s) => !s.labels || s.labels.length === s.max - s.min + 1, { message: 'One label for each point.' })
  .refine((s) => Object.keys(s.anchors ?? {}).every((k) => Number(k) >= s.min && Number(k) <= s.max), {
    message: 'An anchor names a point of the scale.',
  });

const common = { key, text: words(600), helper: words(600).optional(), required: z.boolean() };

const choiceQuestion = z
  .object({ ...common, kind: z.literal('choice'), options: options(2, 12), group: z.boolean().optional() })
  .strict();
const scaleQuestion = z.object({ ...common, kind: z.literal('scale'), scale }).strict();
const pickQuestion = z
  .object({ ...common, kind: z.literal('pick'), options: options(2, 100), min: point.min(1), max: point.min(1) })
  .strict()
  .refine((q) => q.min <= q.max && q.max <= q.options.length, { message: 'Pick between min and max of the options.' });
const rateItem = z
  .object({
    key,
    label: words(100),
    text: words(400),
    type: z
      .string()
      .regex(/^[a-z][a-z-]{0,39}$/)
      .optional(),
  })
  .strict();
const rateQuestion = z
  .object({
    ...common,
    kind: z.literal('rate'),
    scale,
    items: z
      .array(rateItem)
      .min(1)
      .max(30)
      .refine((list) => new Set(list.map((i) => i.key)).size === list.length, { message: 'Item keys are unique.' }),
    allowUnknown: z.boolean().optional(),
    unknownLabel: words(60).optional(),
  })
  .strict();
const textQuestion = z.object({ ...common, kind: z.literal('text'), maxLength: point.min(1).max(2000) }).strict();

const question = z.union([choiceQuestion, scaleQuestion, pickQuestion, rateQuestion, textQuestion]);

/**
 * A rater form: its key and version, the words that open and close it, the raters' own privacy notice (its points and
 * the consent a rater ticks, which says they are 18 or over), and 1 to 30 questions of five kinds:
 * - `choice`: one option of 2 to 12; at most one is the form's relationship `group`, by which answers are pooled;
 * - `scale`: one whole point of a scale (0 ≤ min < max ≤ 10), with a label per point or anchors;
 * - `pick`: `min` to `max` different options, of 2 to 100 (the adjectives);
 * - `rate`: each of 1 to 30 items on one scale, with *Can't say* where `allowUnknown`; an item's `type` is for the
 *   scoring only (#618) and is never shown to a rater;
 * - `text`: written, of at most `maxLength` characters.
 */
export const raterFormSchema = z
  .object({
    key,
    version: point.min(1).max(1_000_000),
    title: words(200),
    welcome: words(2000),
    thanks: words(2000),
    minutes: point.min(1).max(60).optional(),
    privacy: z.object({ title: words(200), points: z.array(words(600)).min(1).max(15), consent: words(600) }).strict(),
    questions: z
      .array(question)
      .min(1)
      .max(30)
      .refine((list) => new Set(list.map((q) => q.key)).size === list.length, { message: 'Question keys are unique.' })
      .refine((list) => list.filter((q) => q.kind === 'choice' && q.group).length <= 1, {
        message: 'At most one question is the relationship group.',
      }),
  })
  .strict();

/** A rater form, as the seed writes it and a link opens it. */
export type RaterForm = z.infer<typeof raterFormSchema>;
/** One of a rater form's questions. */
export type RaterQuestion = RaterForm['questions'][number];

/** A form checked: the form, or each problem as `path: message`. */
export type RaterFormCheck =
  { readonly ok: true; readonly form: RaterForm } | { readonly ok: false; readonly problems: string[] };

/** Checks `value` as a rater form. */
export function checkRaterForm(value: unknown): RaterFormCheck {
  const result = raterFormSchema.safeParse(value);
  return result.success ? { ok: true, form: result.data } : { ok: false, problems: issueLines(result.error) };
}

/** `text` with every {@link NAME_PLACEHOLDER} replaced by `name`, the name the person chose for their raters. */
export function withName(text: string, name: string): string {
  return text.split(NAME_PLACEHOLDER).join(name);
}

/** A rater's answer to one question: an option's key, a point, options' keys, items' points (null: can't say) or text. */
export type RaterAnswer = string | number | readonly string[] | Readonly<Record<string, number | null>>;

/** A rater's answers, by question key; a question left out isn't answered. */
export type RaterAnswers = Readonly<Record<string, RaterAnswer>>;

/**
 * Why an answer doesn't fit, the database's codes (`brand_rater_answers_problem`): `unknown` (no such question),
 * `required`, `invalid`, `too_long` and `blank`.
 */
export type RaterAnswerProblem = 'unknown' | 'required' | 'invalid' | 'too_long' | 'blank';

/** What a rater is told for each problem, next to the question. */
export const RATER_ANSWER_MESSAGES: Readonly<Record<RaterAnswerProblem, string>> = {
  unknown: 'This isn’t one of the questions.',
  required: 'Answer this question to send your view.',
  invalid: 'Choose from the options given.',
  too_long: 'This answer is too long.',
  blank: 'Write something, or leave it empty.',
};

const isWholeIn = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Why `value` doesn't answer `q`, or null when it does. `value` is present and not null. */
function problemOf(q: RaterQuestion, value: unknown): RaterAnswerProblem | null {
  switch (q.kind) {
    case 'choice':
      return typeof value === 'string' && q.options.some((o) => o.key === value) ? null : 'invalid';
    case 'scale':
      return isWholeIn(value, q.scale.min, q.scale.max) ? null : 'invalid';
    case 'pick': {
      if (!Array.isArray(value) || value.length < q.min || value.length > q.max) return 'invalid';
      const picks: unknown[] = value;
      if (new Set(picks).size !== picks.length) return 'invalid';
      return picks.every((p) => typeof p === 'string' && q.options.some((o) => o.key === p)) ? null : 'invalid';
    }
    case 'rate': {
      if (!isRecord(value)) return 'invalid';
      if (Object.keys(value).some((k) => !q.items.some((i) => i.key === k))) return 'invalid';
      const fits = q.items.every((i) => {
        if (!(i.key in value)) return false;
        const point = value[i.key];
        return isWholeIn(point, q.scale.min, q.scale.max) || (point === null && q.allowUnknown === true);
      });
      return fits ? null : 'invalid';
    }
    case 'text':
      if (typeof value !== 'string') return 'invalid';
      if (!/\S/.test(value)) return 'blank';
      return charCount(value) > q.maxLength ? 'too_long' : null;
  }
}

/**
 * Every problem of `answers` against `form`, by question key (an unknown key by itself), the same rules as the
 * database's `brand_rater_answers_problem`: empty when they fit. Something that isn't an object is a problem of
 * `answers`.
 */
export function raterAnswerProblems(form: RaterForm, answers: unknown): Record<string, RaterAnswerProblem> {
  if (!isRecord(answers)) return { answers: 'invalid' };
  const problems: Record<string, RaterAnswerProblem> = {};
  for (const k of Object.keys(answers)) if (!form.questions.some((q) => q.key === k)) problems[k] = 'unknown';
  for (const q of form.questions) {
    const value = answers[q.key];
    if (value === undefined || value === null) {
      if (q.required) problems[q.key] = 'required';
      continue;
    }
    const problem = problemOf(q, value);
    if (problem) problems[q.key] = problem;
  }
  return problems;
}

/** Whether a rate question's every item is answered (a point or *Can't say*), for the page's progress. */
export function isAnswered(q: RaterQuestion, value: RaterAnswer | undefined): boolean {
  if (value === undefined) return false;
  return problemOf(q, value) === null;
}
