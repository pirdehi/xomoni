// Your brand at a glance (#566): the few things a person's brand book settles, on one card: their primary archetype,
// their personality in a line, their palette with its contrast check, their two fonts, and their goal with the first
// step of their 90-day plan. Read from the book's current version (as the person edited it) with `display.ts`'s
// lenient reader, the goal from the start page and the archetype's name from their archetype inventory's result. A
// part the book doesn't hold is left out, never made up. Pure.
import type { Block } from './blocks';
import { type PaletteCheck, type PaletteColour, checkPalette } from './contrast';
import { type DisplaySection, readBook } from './display';
import type { BrandFontName } from './fonts';
import { visualIdentityOf } from './visual';

/** The longest line the card shows for the personality and the first step, in characters. */
export const GLANCE_LINE_LENGTH = 180;

/** A brand at a glance; each part null (or the palette empty) when the book or the results don't hold it. */
export interface BrandGlance {
  /** The primary archetype's name, as the archetype inventory names it. */
  readonly primaryArchetype: string | null;
  /** The personality in one line: the first sentence of the book's personality profile. */
  readonly personality: string | null;
  /** The palette: the visual section's first swatches. */
  readonly palette: readonly PaletteColour[];
  /** Its text and background check; null for fewer than two colours. */
  readonly paletteCheck: PaletteCheck | null;
  /** The heading and body fonts: the visual section's typography block. */
  readonly fonts: { readonly heading: BrandFontName; readonly body: BrandFontName } | null;
  /** The person's goal, as they wrote it on the start page. */
  readonly goal: string | null;
  /** The 90-day plan's first step: its first list item, else its first sentence. */
  readonly firstStep: string | null;
}

/** `text`'s first sentence on one line, cut on a word to at most `max` characters with an ellipsis. */
export function firstLine(text: string, max = GLANCE_LINE_LENGTH): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const sentence = /^.+?[.!?](?=\s|$)/u.exec(flat)?.[0] ?? flat;
  const chars = Array.from(sentence);
  if (chars.length <= max) return sentence;
  const cut = chars.slice(0, max - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/u, '')}…`;
}

/** The first block of `type` among `blocks`. */
function first<T extends Block['type']>(blocks: readonly Block[], type: T): Extract<Block, { type: T }> | undefined {
  return blocks.find((block): block is Extract<Block, { type: T }> => block.type === type);
}

/** A section's first sentence: its first paragraph's, else its first list item's; null when it has neither. */
function leadOf(section: DisplaySection | undefined, prefer: 'paragraph' | 'list'): string | null {
  if (!section) return null;
  const paragraph = first(section.blocks, 'paragraph')?.text;
  const item = first(section.blocks, 'list')?.items[0];
  const lead = prefer === 'list' ? (item ?? paragraph) : (paragraph ?? item);
  return lead === undefined ? null : firstLine(lead);
}

/**
 * The glance from the book's current version as stored (`sections`), the person's goal and their primary archetype's
 * name. Null when the book has no section to read: the card isn't shown.
 */
export function brandGlance(parts: {
  readonly sections: unknown;
  readonly goal: string | null;
  readonly primaryArchetype: string | null;
}): BrandGlance | null {
  const book = readBook(parts.sections);
  if (book.unreadable || book.sections.length === 0) return null;
  const byKey = new Map(book.sections.map((section) => [section.key, section]));
  const visual = visualIdentityOf(byKey.get('visual')?.blocks ?? []);
  const palette = visual.palette ?? [];
  const goal = parts.goal?.trim() ? parts.goal.trim() : null;
  return {
    primaryArchetype: parts.primaryArchetype?.trim() ? parts.primaryArchetype.trim() : null,
    personality: leadOf(byKey.get('personality'), 'paragraph'),
    palette,
    paletteCheck: checkPalette(palette),
    fonts: visual.fonts,
    goal,
    firstStep: leadOf(byKey.get('plan-90'), 'list'),
  };
}
