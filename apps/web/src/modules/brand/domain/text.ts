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
 * What looks like an HTML or XML tag: `<` then a letter, `/` or `!`, up to the next `>` (`<b>`, `</p>`, `<br/>`,
 * `<!-- -->`, `<script src=…>`). A `<` that a letter doesn't follow is prose (`< 5 years`, `x <= 3`, `<3`), and passes.
 */
export const MARKUP_TAG = /<\/?[a-z!][^>]*>/i;

/** Whether `text` holds what looks like an HTML or XML tag ({@link MARKUP_TAG}). */
export function hasMarkup(text: string): boolean {
  return MARKUP_TAG.test(text);
}

/**
 * A string that isn't blank, has at most `max` characters (code points) and holds no HTML or XML tag (#542: the
 * brand book's text is plain text, so a tag in it is refused rather than stored and shown as text). It is kept
 * exactly as written, never trimmed or cleaned, so what a person typed or the AI wrote is what is stored. A literal
 * `<` in prose (`< 5 years`) passes.
 */
export function plainText(max: number) {
  return z
    .string()
    .refine((text) => text.trim() !== '', { message: 'Write something here.' })
    .refine((text) => charCount(text) <= max, { message: `At most ${max} characters.` })
    .refine((text) => !hasMarkup(text), { message: 'Plain text only, with no HTML tags.' });
}

/** The problems zod found, one line each, with where: `items.3.dimension: No dimension "x".` */
export function issueLines(error: z.ZodError): string[] {
  return error.issues.map((issue) => (issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message));
}
