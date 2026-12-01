// Plain text as the brand book stores it (#539), and the lines a check's problems are told in. Text is counted in code
// points, as Postgres's `char_length` counts it, so a limit means the same here and in the database's checks, whatever
// emoji or script a person writes in.
import { z } from 'zod';

// Before any schema is built: zod otherwise probes `new Function`, which the site's CSP blocks (ADR-0014).
z.config({ jitless: true });

/** How many characters `text` has, counted as Postgres's `char_length` counts them: one per code point. */
export function charCount(text: string): number {
  let count = 0;
  for (const _ of text) count++;
  return count;
}

/**
 * A string that isn't blank and has at most `max` characters (code points). It is kept exactly as written: plain text,
 * never HTML, and never trimmed, so what a person typed is what is stored.
 */
export function plainText(max: number) {
  return z
    .string()
    .refine((text) => text.trim() !== '', { message: 'Write something here.' })
    .refine((text) => charCount(text) <= max, { message: `At most ${max} characters.` });
}

/** The problems zod found, one line each, with where: `items.3.dimension: No dimension "x".` */
export function issueLines(error: z.ZodError): string[] {
  return error.issues.map((issue) => (issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message));
}
