// The brand book's blocks, as the PRD's contract fixes them (#540): a section is `{ key, title, blocks }`, a block one
// of six types, all text plain, never HTML. The gateway validates every section and analysis the model writes against
// this before anyone sees it.
//
// Temporary: `modules/brand` (#539) owns the block schema. Until it merges, this local copy stands in; the composition
// root (`server/gateway.ts`) is the only place that chooses the schema, so switching to brand's is one import there,
// and this file goes. Pure.
import { z } from 'zod';

// Before any schema is built: zod otherwise probes `new Function`, which the site's Content-Security-Policy blocks.
z.config({ jitless: true });

/** The brand book's 20 sections, in order (the PRD's contract). */
export const SECTION_KEYS = [
  'cover',
  'at-a-glance',
  'story',
  'primary-archetype',
  'secondary-archetype',
  'personality',
  'values',
  'strengths',
  'identity-prism',
  'audience',
  'positioning',
  'promise-proof',
  'pillars',
  'voice',
  'messages',
  'bios',
  'visual',
  'channels',
  'plan-90',
  'guardrails',
] as const;

/** Whether `key` is one of the brand book's 20 sections. */
export function isSectionKey(key: string): boolean {
  return (SECTION_KEYS as readonly string[]).includes(key);
}

/** The contract's limits: blocks in a section, characters in a text, items in a list. */
export const BLOCK_LIMITS = { blocks: 40, text: 2_000, items: 30 } as const;

/** Whether a character may never appear in the model's text: control (but tab and line breaks), zero-width, direction. */
function unsafeChar(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  if (code === 0x09 || code === 0x0a || code === 0x0d) return false;
  return (
    code <= 0x1f ||
    (code >= 0x7f && code <= 0x9f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x2028 && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/** A tag such as `<b>`, `</p>` or `<!--`: the contract's text is plain, never HTML. */
const HTML_TAG = /<\/?[a-z!][^>]*>/i;

/** One text: not empty, at most 2,000 characters, plain (no tag, no control or direction character). */
const text = z
  .string()
  .trim()
  .min(1)
  .refine((value) => Array.from(value).length <= BLOCK_LIMITS.text, 'longer than 2000 characters')
  .refine((value) => !HTML_TAG.test(value), 'holds HTML; text must be plain')
  .refine((value) => !Array.from(value).some(unsafeChar), 'holds a control or direction character');

/** One block of a section, by its `type`; no field outside its shape. */
export const blockSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('heading'), text }),
  z.strictObject({ type: z.literal('paragraph'), text }),
  z.strictObject({ type: z.literal('list'), items: z.array(text).min(1).max(BLOCK_LIMITS.items) }),
  z.strictObject({ type: z.literal('quote'), text, by: text.optional() }),
  z.strictObject({
    type: z.literal('pairs'),
    items: z
      .array(z.strictObject({ label: text, value: text }))
      .min(1)
      .max(BLOCK_LIMITS.items),
  }),
  z.strictObject({
    type: z.literal('swatches'),
    items: z
      .array(z.strictObject({ name: text, hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'not a #RRGGBB colour') }))
      .min(1)
      .max(BLOCK_LIMITS.items),
  }),
]);

/** One block: a heading, a paragraph, a list, a quote, label/value pairs or colour swatches. */
export type Block = z.infer<typeof blockSchema>;

/** A section's blocks: one to 40. */
const blocks = z.array(blockSchema).min(1).max(BLOCK_LIMITS.blocks);

/** One section of the brand book: its key (one of the contract's 20), its title and its blocks. */
export const sectionSchema = z.strictObject({
  key: z.string().refine(isSectionKey, 'no such section'),
  title: text,
  blocks,
});

/** One section of the brand book. */
export type Section = z.infer<typeof sectionSchema>;

/**
 * One analysis (#538's output): its kind as `key` (`archetype`, `personality` or `professional`), a title and its
 * blocks, one to two pages.
 */
export const analysisSchema = z.strictObject({
  key: z.enum(['archetype', 'personality', 'professional']),
  title: text,
  blocks,
});

/** One analysis's content, as `brand_analyses.content` keeps it. */
export type AnalysisContent = z.infer<typeof analysisSchema>;
