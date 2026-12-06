// Editing the brand book block by block (#543): the operations the editor makes on a draft (add, change, move and
// delete a block, a list's items, a pairs block's rows and a swatches block's colours, and a typography block's two
// fonts from the curated list, #566), the contract's limits with a
// message for each, and what the page sends to save (only the sections that changed, and the title). A draft may hold
// what can't be saved yet (an empty paragraph while it is typed); `blockProblems` says where, in the blocks' own words,
// and nothing is saved until there are none. Every text is plain text, never HTML (ADR-0014). Pure.
import { z } from 'zod';
import { isSessionId } from './answer-write';
import { BLOCK_LIMITS, type Block, type BlockType, type BookSection, blockSchema, sectionSchema } from './blocks';
import { BOOK_SECTION_KEYS, type BookSectionKey, isBookSectionKey } from './book';
import type { BrandFontName } from './fonts';
import { plainText } from './text';

/** The kinds of block, in the order the editor offers them. */
export const BLOCK_TYPES: readonly BlockType[] = [
  'heading',
  'paragraph',
  'list',
  'quote',
  'pairs',
  'swatches',
  'typography',
];

/** Each kind of block's name, as the editor's menu and labels say it. */
export const BLOCK_NAMES: Readonly<Record<BlockType, string>> = {
  heading: 'Heading',
  paragraph: 'Paragraph',
  list: 'List',
  quote: 'Quote',
  pairs: 'Label and value pairs',
  swatches: 'Colour swatches',
  typography: 'Fonts',
};

/** The colour a new swatch starts with: a mid grey the person changes. */
export const NEW_SWATCH_HEX = '#808080';

/** The fonts a new typography block starts with: an editorial serif for headings and a clear sans for text. */
export const NEW_TYPOGRAPHY: Readonly<{ heading: BrandFontName; body: BrandFontName }> = {
  heading: 'Source Serif 4',
  body: 'Inter',
};

/**
 * A new block of `type`, empty, for the person to fill in: a list, pairs or swatches block with one empty entry, and
 * a typography block with a plain pair the person changes.
 */
export function newBlock(type: BlockType): Block {
  switch (type) {
    case 'heading':
    case 'paragraph':
    case 'quote':
      return { type, text: '' };
    case 'list':
      return { type, items: [''] };
    case 'pairs':
      return { type, items: [{ label: '', value: '' }] };
    case 'swatches':
      return { type, items: [{ name: '', hex: NEW_SWATCH_HEX }] };
    case 'typography':
      return { type, heading: { font: NEW_TYPOGRAPHY.heading }, body: { font: NEW_TYPOGRAPHY.body } };
  }
}

/** One role of a typography block, the heading font or the body font. */
export type FontRole = 'heading' | 'body';

/** A typography block with `role`'s font changed to `font`, keeping why it fits. */
export function withFont(
  block: Extract<Block, { type: 'typography' }>,
  role: FontRole,
  font: BrandFontName,
): Extract<Block, { type: 'typography' }> {
  return { ...block, [role]: { ...block[role], font } };
}

/** A typography block with why `role`'s font fits as the person typed it: an empty field means none. */
export function withFontWhy(
  block: Extract<Block, { type: 'typography' }>,
  role: FontRole,
  why: string,
): Extract<Block, { type: 'typography' }> {
  const { font } = block[role];
  return { ...block, [role]: why === '' ? { font } : { font, why } };
}

/** `list` with `value` put in at `index` (clamped to the list). */
export function insertAt<T>(list: readonly T[], index: number, value: T): T[] {
  const at = Math.max(0, Math.min(list.length, index));
  return [...list.slice(0, at), value, ...list.slice(at)];
}

/** `list` without the entry at `index`; the same entries when there is none there. */
export function removeAt<T>(list: readonly T[], index: number): T[] {
  return list.filter((_, i) => i !== index);
}

/** `list` with the entry at `index` replaced by `value`; the same entries when there is none there. */
export function replaceAt<T>(list: readonly T[], index: number, value: T): T[] {
  return list.map((entry, i) => (i === index ? value : entry));
}

/** `list` with the entry at `from` moved to `to`; the same entries when either is outside the list. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return [...list];
  const moved = list[from] as T;
  const rest = removeAt(list, from);
  return insertAt(rest, to, moved);
}

/** Whether another block fits in a section: at most 40. */
export function canAddBlock(blocks: readonly Block[]): boolean {
  return blocks.length < BLOCK_LIMITS.blocksPerSection;
}

/** Whether another entry fits in a list, pairs or swatches block: at most 30. */
export function canAddItem(items: readonly unknown[]): boolean {
  return items.length < BLOCK_LIMITS.listItems;
}

/** Whether an entry can be taken out of a list, pairs or swatches block: it keeps at least one. */
export function canRemoveItem(items: readonly unknown[]): boolean {
  return items.length > 1;
}

/** What the editor says when a section is full. */
export const BLOCKS_FULL = `A section holds at most ${String(BLOCK_LIMITS.blocksPerSection)} blocks. Delete one to add another.`;

/** What the editor says when a list, pairs or swatches block is full. */
export const ITEMS_FULL = `A block holds at most ${String(BLOCK_LIMITS.listItems)} entries. Delete one to add another.`;

/** A quote's attribution as the person typed it: an empty field means none. */
export function withQuoteBy(block: Extract<Block, { type: 'quote' }>, by: string): Block {
  return by === '' ? { type: 'quote', text: block.text } : { type: 'quote', text: block.text, by };
}

/**
 * Where a block's problems are and what they are, by field: `text`, `by`, `items` (the block's entries as a whole),
 * `items.3` (a list's fourth entry), `items.2.label`, `items.2.value`, `items.0.name`, `items.0.hex`, `heading.font`,
 * `body.why`. Empty when the block can be saved.
 */
export type BlockProblems = Readonly<Record<string, string>>;

/** The block's problems by field, in the blocks' own words ("Write something here.", "At most 2000 characters."). */
export function blockProblems(block: Block): BlockProblems {
  const result = blockSchema.safeParse(block);
  if (result.success) return {};
  const problems: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const path = issue.path.join('.') || 'block';
    problems[path] ??= issue.message;
  }
  return problems;
}

/** A section title's problem, or null: 1 to 200 characters of plain text. */
export function titleProblem(title: string): string | null {
  const result = plainText(BLOCK_LIMITS.titleLength).safeParse(title);
  return result.success ? null : (result.error.issues[0]?.message ?? 'Check this title.');
}

/** How many problems a section has: its title's and each block's. */
export function sectionProblemCount(section: BookSection): number {
  const title = titleProblem(section.title) === null ? 0 : 1;
  return section.blocks.reduce((sum, block) => sum + Object.keys(blockProblems(block)).length, title);
}

/** Whether every section of a draft can be saved. */
export function draftValid(sections: readonly BookSection[]): boolean {
  return sections.every((section) => sectionProblemCount(section) === 0);
}

/** Whether two sections are the same: key, title and every block, field by field. */
export function sameSection(a: BookSection, b: BookSection): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The sections of `draft` that differ from `base`, by key, in the book's order. */
export function changedSections(
  base: readonly BookSection[],
  draft: readonly BookSection[],
): Partial<Record<BookSectionKey, BookSection>> {
  const before = new Map(base.map((section) => [section.key, section]));
  const changed: Partial<Record<BookSectionKey, BookSection>> = {};
  for (const section of draft) {
    const was = before.get(section.key);
    if (!was || !sameSection(was, section)) changed[section.key] = section;
  }
  return changed;
}

/** The longest book title, as the database keeps it. */
export const BOOK_TITLE_LENGTH = 200;

/** A new book's title, as the database's default: the person changes it in the editor. */
export const DEFAULT_BOOK_TITLE = 'My brand book';

/** A book's title: plain text, 1 to 200 characters. */
export const bookTitleSchema = plainText(BOOK_TITLE_LENGTH);

/**
 * The most bytes a save may send: the changed sections and the title, as UTF-8 JSON. Under the 1 MB Server Actions
 * take, so an edit that is too large is refused with a message rather than by the server.
 */
export const BOOK_SAVE_MAX_BYTES = 800_000;

/** The bytes of `value` as UTF-8 JSON. */
export function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/**
 * What the editor sends to save: the book, the version the edit started from (`base`, so an edit made over a newer
 * version from another tab is refused as stale), and the changes: the title, the sections that changed, or both.
 */
export interface BookSave {
  readonly book: string;
  readonly base: string;
  readonly title?: string;
  readonly sections: Partial<Record<BookSectionKey, BookSection>>;
}

const saveSchema = z.strictObject({
  book: z.custom<string>(isSessionId),
  base: z.custom<string>(isSessionId),
  title: z.unknown().optional(),
  sections: z.record(z.string(), z.unknown()).optional(),
});

/** Why a save can't be taken: not one (`bad_input`), a block that doesn't fit (`invalid_book`), or too large. */
export type SaveCheck =
  | { readonly ok: true; readonly save: BookSave }
  | { readonly ok: false; readonly problem: 'bad_input' | 'invalid_book' | 'book_too_large' };

/**
 * Checks what a page sent to save (untrusted): its size first; then its shape (the ids, only known sections, each
 * under its own key, and something to change), which is `bad_input` when wrong; then the title and each section by the
 * blocks' rules (plain text, the limits), which is `invalid_book`.
 */
export function checkBookSave(json: unknown): SaveCheck {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return { ok: false, problem: 'bad_input' };
  if (jsonBytes(json) > BOOK_SAVE_MAX_BYTES) return { ok: false, problem: 'book_too_large' };
  const shape = saveSchema.safeParse(json);
  if (!shape.success) return { ok: false, problem: 'bad_input' };
  const { book, base, title, sections = {} } = shape.data;
  const entries = Object.entries(sections);
  if (title === undefined && entries.length === 0) return { ok: false, problem: 'bad_input' };
  if (entries.some(([key, section]) => !isBookSectionKey(key) || !hasKey(section, key)))
    return { ok: false, problem: 'bad_input' };

  const checkedTitle = title === undefined ? null : bookTitleSchema.safeParse(title);
  if (checkedTitle && !checkedTitle.success) return { ok: false, problem: 'invalid_book' };
  // Keyed by the book's own section keys, never by a name the page sent.
  const changed: Partial<Record<BookSectionKey, BookSection>> = {};
  for (const key of BOOK_SECTION_KEYS) {
    if (!Object.hasOwn(sections, key)) continue;
    const checked = sectionSchema.safeParse(sections[key]);
    if (!checked.success) return { ok: false, problem: 'invalid_book' };
    changed[key] = checked.data;
  }
  return {
    ok: true,
    save: { book, base, ...(checkedTitle ? { title: checkedTitle.data } : {}), sections: changed },
  };
}

/** Whether a section sent to save names the key it is sent under. */
const hasKey = (section: unknown, key: string): boolean =>
  typeof section === 'object' && section !== null && (section as Record<string, unknown>).key === key;

/** A whole book with `changes` put in place of its sections, in the book's order. */
export function applyChanges(
  base: readonly BookSection[],
  changes: Partial<Record<BookSectionKey, BookSection>>,
): BookSection[] {
  const byKey = new Map(base.map((section) => [section.key, section]));
  return BOOK_SECTION_KEYS.flatMap((key) => {
    const section = changes[key] ?? byKey.get(key);
    return section ? [section] : [];
  });
}

/**
 * The cover with `name` as the name on it: its first heading's text, or a heading put first when it has none. The
 * cover is never sent to the brand AI (`sectionsBefore`), so the name stays the person's own.
 */
export function withCoverName(cover: BookSection, name: string): BookSection {
  const index = cover.blocks.findIndex((block) => block.type === 'heading');
  const blocks =
    index === -1
      ? canAddBlock(cover.blocks)
        ? insertAt(cover.blocks, 0, { type: 'heading', text: name })
        : cover.blocks
      : replaceAt(cover.blocks, index, { type: 'heading', text: name });
  return { ...cover, blocks };
}

/** The name on a cover: its first heading's text, or empty when it has none. */
export function nameOnCover(cover: BookSection): string {
  const heading = cover.blocks.find((block) => block.type === 'heading');
  return heading?.type === 'heading' ? heading.text : '';
}
