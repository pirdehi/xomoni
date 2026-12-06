// The brand book's content model (#539): a section is a list of blocks, each one of seven kinds, all plain
// text, never HTML, so the editor needs no contenteditable and the page no raw HTML (ADR-0014). The AI's JSON and
// every edit pass this schema before they are stored, and the database checks the same limits again
// (`brand_valid_section`), so a stored book always fits it. The typography block (#566) names a heading font and a
// body font, each only from the curated list (`fonts.ts`): a name is a key into that list, never a CSS value. Pure.
import { z } from 'zod';
import { BOOK_SECTION_KEYS, type BookSectionKey, isBookSectionKey } from './book';
import { BRAND_FONT_NAMES } from './fonts';
import { issueLines, plainText } from './text';

/** The contract's limits: blocks in a section, characters in a text, items in a list; and a section title's length. */
export const BLOCK_LIMITS = { blocksPerSection: 40, textLength: 2000, listItems: 30, titleLength: 200 } as const;

/** A colour as `#RRGGBB`. */
export const HEX_COLOUR = /^#[0-9A-Fa-f]{6}$/;

const text = plainText(BLOCK_LIMITS.textLength);

/** A font of the curated list, by its exact family name (`fonts.ts`); anything else is refused. */
export const brandFontSchema = z.enum(BRAND_FONT_NAMES, { error: 'Choose a font from the list.' });

/** One role of a typography block: the font, and optionally why it fits. */
const fontChoice = z.strictObject({ font: brandFontSchema, why: text.optional() });

/** A list of 1 to 30 entries. */
function items<T extends z.ZodType>(entry: T) {
  return z.array(entry).min(1).max(BLOCK_LIMITS.listItems);
}

/** One block of a section, by its `type`. */
export const blockSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('heading'), text }),
  z.strictObject({ type: z.literal('paragraph'), text }),
  z.strictObject({ type: z.literal('list'), items: items(text) }),
  z.strictObject({ type: z.literal('quote'), text, by: text.optional() }),
  z.strictObject({ type: z.literal('pairs'), items: items(z.strictObject({ label: text, value: text })) }),
  z.strictObject({
    type: z.literal('swatches'),
    items: items(z.strictObject({ name: text, hex: z.string().regex(HEX_COLOUR, 'A colour is #RRGGBB.') })),
  }),
  z.strictObject({ type: z.literal('typography'), heading: fontChoice, body: fontChoice }),
]);

/** A block: a heading, a paragraph, a list, a quote, label–value pairs, colour swatches, or a font pair. */
export type Block = z.output<typeof blockSchema>;

/** The kinds of block. */
export type BlockType = Block['type'];

/** One section: its key, its title and up to 40 blocks. */
export const sectionSchema = z.strictObject({
  key: z.custom<BookSectionKey>(isBookSectionKey, { message: 'No such section.' }),
  title: plainText(BLOCK_LIMITS.titleLength),
  blocks: z.array(blockSchema).max(BLOCK_LIMITS.blocksPerSection),
});

/** One section of the brand book. */
export type BookSection = z.output<typeof sectionSchema>;

/**
 * A whole book, as a version stores it (`brand_book_versions.sections`): all twenty sections, each once, in the
 * book's order.
 */
export const bookSchema = z.array(sectionSchema).superRefine((sections, ctx) => {
  const keys = sections.map((section) => section.key);
  if (keys.length !== BOOK_SECTION_KEYS.length || keys.some((key, index) => key !== BOOK_SECTION_KEYS[index]))
    ctx.addIssue({ code: 'custom', message: 'A book has all twenty sections, each once, in order.' });
});

/** What checking a section or a book found: the value, or each problem as `path: message`. */
export type ContentCheck<T> = { ok: true; value: T } | { ok: false; problems: string[] };

/** Checks one section, such as the AI's answer for `expected`: its blocks, its limits, and that it is that section. */
export function parseSection(json: unknown, expected?: BookSectionKey): ContentCheck<BookSection> {
  const result = sectionSchema.safeParse(json);
  if (!result.success) return { ok: false, problems: issueLines(result.error) };
  if (expected !== undefined && result.data.key !== expected)
    return { ok: false, problems: [`key: Expected the section "${expected}".`] };
  return { ok: true, value: result.data };
}

/** Checks a whole book before it is saved as a version. */
export function parseBook(json: unknown): ContentCheck<readonly BookSection[]> {
  const result = bookSchema.safeParse(json);
  return result.success ? { ok: true, value: result.data } : { ok: false, problems: issueLines(result.error) };
}
