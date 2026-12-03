// What the model must answer, and how its answer is read (#540). Every task asks for one JSON object; the gateway
// parses it, checks it against the task's schema, and turns what is wrong into a short problem the model can be told
// on its one retry. A problem names paths and rules, never the answer's own text. Pure.
import { z } from 'zod';

// Before any schema is built: zod otherwise probes `new Function`, which the site's Content-Security-Policy blocks.
z.config({ jitless: true });

/** The result of checking an answer: the value in the task's type, or what is wrong with it. */
export type Validation<T> = { ok: true; value: T } | { ok: false; problem: string };

/** Checks an `unknown` value (parsed JSON) against one shape. */
export type Validator<T> = (value: unknown) => Validation<T>;

/** At most this many issues are named in a problem, and a problem is at most this long. */
const MAX_ISSUES = 8;
const MAX_PROBLEM = 600;

/** A zod error as a short problem: up to eight issues, each `path: message`. */
export function describeIssues(error: z.ZodError): string {
  const lines = error.issues.slice(0, MAX_ISSUES).map((issue) => {
    const path = issue.path.map(String).join('.');
    return path ? `${path}: ${issue.message}` : issue.message;
  });
  const more = error.issues.length > MAX_ISSUES ? `; and ${error.issues.length - MAX_ISSUES} more` : '';
  return `${lines.join('; ')}${more}`.slice(0, MAX_PROBLEM);
}

/** A validator from a zod schema. */
export function validatorOf<T>(schema: z.ZodType<T>): Validator<T> {
  return (value) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false, problem: describeIssues(parsed.error) };
  };
}

/**
 * The model's content as one JSON object. JSON mode should give exactly that, but a model may still wrap it in a
 * Markdown fence or a sentence: the object between the first `{` and the last `}` is tried too. Anything else, an
 * array or a bare value included, is a problem.
 */
export function parseModelJson(content: string): Validation<Record<string, unknown>> {
  const trimmed = content.trim();
  if (!trimmed) return { ok: false, problem: 'the reply was empty' };
  const candidates = [trimmed];
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(trimmed.slice(start, end + 1));
  for (const candidate of candidates) {
    try {
      const value: unknown = JSON.parse(candidate);
      if (typeof value === 'object' && value !== null && !Array.isArray(value))
        return { ok: true, value: value as Record<string, unknown> };
    } catch {
      // Try the next candidate.
    }
  }
  return { ok: false, problem: 'the reply was not one JSON object' };
}

/** One plain line the model writes for a task of the gateway's own (a question, a reason, an answer). */
const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .refine((value) => Array.from(value).length <= max, `longer than ${max} characters`)
    .refine((value) => !/<\/?[a-z!][^>]*>/i.test(value), 'holds HTML; text must be plain');

/** A section key of the brand book in an answer: lowercase words joined by hyphens. */
const sectionKey = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'not a section key');

/**
 * The interview's follow-up questions (prompt `interview`): five to eight, each with the question shown to the person
 * (at most 220 characters), its purpose for Xomoni's team, and the one to three book sections its answer feeds.
 */
export const interviewSchema = z.strictObject({
  questions: z
    .array(
      z.strictObject({
        text: line(220),
        purpose: line(300),
        sections: z.array(sectionKey).min(1).max(3),
      }),
    )
    .min(5)
    .max(8),
});

/** The interview's follow-up questions. */
export type InterviewQuestions = z.infer<typeof interviewSchema>;

/**
 * The domain guardrail's classification (prompt `guardrail.classify`): whether a text is about branding, personal
 * branding, career positioning, self-presentation or the person's own results, and why in a few words.
 */
export const classificationSchema = z
  .strictObject({ in_domain: z.boolean(), reason: line(300) })
  .transform(({ in_domain, reason }) => ({ inDomain: in_domain, reason }));

/** The guardrail's classification, in the gateway's own words. */
export type Classification = z.infer<typeof classificationSchema>;

/** A knowledge note's slug, as the coach names the notes it relied on. */
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/, 'not a note slug');

/**
 * The coach's answer (prompt `coach`): whether the question is within the domain, the answer in plain text (at most
 * 4,000 characters; empty when it isn't, and never shown then), and the slugs of the notes it relied on.
 */
export const coachAnswerSchema = z
  .strictObject({
    in_domain: z.boolean(),
    answer: z.string().trim().max(4_000),
    notes: z.array(slug).max(20).default([]),
  })
  .refine(({ in_domain, answer }) => !in_domain || answer.length > 0, {
    message: 'an answer within the domain is empty',
    path: ['answer'],
  })
  .refine(({ answer }) => !/<\/?[a-z!][^>]*>/i.test(answer), {
    message: 'holds HTML; text must be plain',
    path: ['answer'],
  })
  .transform(({ in_domain, answer, notes }) => ({ inDomain: in_domain, answer, notes }));

/** The coach's answer, before the output guardrail. */
export type CoachAnswerOutput = z.infer<typeof coachAnswerSchema>;

/** Every string in a value, depth first: what the output guardrail reads in a structured answer. */
export function textsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(textsOf);
  return [];
}
