// Stored brand content read for showing it (#545): a book's version, an analysis. Where `blocks.ts` is strict (what may
// be stored), this is lenient (what was stored, by any version of Xomoni or by hand): a block it can't read is left out
// and counted, never thrown, so one odd block never hides a whole book. Everything stays plain text; nothing here is
// ever treated as HTML. Pure.
import { HEX_COLOUR, type Block } from './blocks';
import { isBookSectionKey, sectionNumber, sectionTitle } from './book';
import { type BrandFontName, isBrandFontName } from './fonts';

/** One section as shown: its title, its number in the book when it is one of the twenty, and its readable blocks. */
export interface DisplaySection {
  /** The section's key, when it has one. */
  readonly key: string | null;
  /** Its place in the book, 1 to 20, for one of the book's sections; null otherwise. */
  readonly number: number | null;
  /** Its title: its own, else the book's title for its key; empty for an untitled part (an analysis's blocks). */
  readonly title: string;
  /** The blocks that could be read, in order. */
  readonly blocks: readonly Block[];
  /** How many blocks or list entries couldn't be read and are left out. */
  readonly skipped: number;
}

/** A book or an analysis as shown. */
export interface DisplayDocument {
  /** Its sections, in order. */
  readonly sections: readonly DisplaySection[];
  /** How many blocks or entries were left out in all. */
  readonly skipped: number;
  /** True when there was content but none of it could be read: the page shows it as raw JSON instead. */
  readonly unreadable: boolean;
}

/** An empty document: nothing stored yet. */
export const EMPTY_DOCUMENT: DisplayDocument = { sections: [], skipped: 0, unreadable: false };

type Obj = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A string with something in it, kept exactly as written; null otherwise. */
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);

/** Reads the entries of a list-like block with `read`, counting the ones it can't. */
function entries<T>(value: unknown, read: (item: unknown) => T | null): { items: T[]; skipped: number } {
  const raw = Array.isArray(value) ? value : [];
  const items: T[] = [];
  for (const item of raw) {
    const read_ = read(item);
    if (read_ !== null) items.push(read_);
  }
  return { items, skipped: raw.length - items.length };
}

/** One role of a typography block: a font of the list, exactly, and why it fits when there is a text; else null. */
function fontChoice(value: unknown): { font: BrandFontName; why?: string } | null {
  if (!isObject(value) || !isBrandFontName(value.font)) return null;
  const why = text(value.why);
  return why === null ? { font: value.font } : { font: value.font, why };
}

/**
 * One block, as far as it can be read: the seven kinds of the contract, each with what it needs (a heading's text, a
 * list's entries, a typography block's two fonts of the list). Unknown fields are ignored; an entry that can't be read
 * is dropped and counted. Null when nothing of the block can be shown: a font that isn't one of the list is never
 * shown, so a stored name can't reach a style.
 */
export function readBlock(value: unknown): { block: Block | null; skipped: number } {
  if (!isObject(value)) return { block: null, skipped: 1 };
  switch (value.type) {
    case 'heading':
    case 'paragraph': {
      const t = text(value.text);
      return t === null ? { block: null, skipped: 1 } : { block: { type: value.type, text: t }, skipped: 0 };
    }
    case 'quote': {
      const t = text(value.text);
      if (t === null) return { block: null, skipped: 1 };
      const by = text(value.by);
      return { block: by === null ? { type: 'quote', text: t } : { type: 'quote', text: t, by }, skipped: 0 };
    }
    case 'list': {
      const { items, skipped } = entries(value.items, text);
      return items.length ? { block: { type: 'list', items }, skipped } : { block: null, skipped: skipped + 1 };
    }
    case 'pairs': {
      const { items, skipped } = entries(value.items, (item) => {
        if (!isObject(item)) return null;
        const label = text(item.label);
        const v = text(item.value);
        return label !== null && v !== null ? { label, value: v } : null;
      });
      return items.length ? { block: { type: 'pairs', items }, skipped } : { block: null, skipped: skipped + 1 };
    }
    case 'swatches': {
      const { items, skipped } = entries(value.items, (item) => {
        if (!isObject(item)) return null;
        const name = text(item.name);
        const hex = typeof item.hex === 'string' && HEX_COLOUR.test(item.hex) ? item.hex : null;
        return name !== null && hex !== null ? { name, hex } : null;
      });
      return items.length ? { block: { type: 'swatches', items }, skipped } : { block: null, skipped: skipped + 1 };
    }
    case 'typography': {
      const heading = fontChoice(value.heading);
      const body = fontChoice(value.body);
      return heading && body
        ? { block: { type: 'typography', heading, body }, skipped: 0 }
        : { block: null, skipped: 1 };
    }
    default:
      return { block: null, skipped: 1 };
  }
}

/** A list of blocks, as far as it can be read: the readable ones in order, and how many were left out. */
export function readBlocks(value: unknown): { blocks: Block[]; skipped: number } {
  const blocks: Block[] = [];
  let skipped = 0;
  for (const raw of Array.isArray(value) ? value : []) {
    const read = readBlock(raw);
    if (read.block) blocks.push(read.block);
    skipped += read.skipped;
  }
  return { blocks, skipped };
}

/** One section (`{ key, title, blocks }`); a missing title is the book's own for its key. */
export function readSection(value: unknown): DisplaySection {
  const section = isObject(value) ? value : {};
  const key = typeof section.key === 'string' && section.key !== '' ? section.key : null;
  const known = key !== null && isBookSectionKey(key) ? key : null;
  const { blocks, skipped } = readBlocks(section.blocks);
  return {
    key,
    number: known ? sectionNumber(known) : null,
    title: text(section.title) ?? (known ? sectionTitle(known) : ''),
    blocks,
    skipped,
  };
}

/** Whether a value looks like a section rather than a block: an object with blocks, or a key and no type. */
const looksLikeSection = (value: unknown): boolean =>
  isObject(value) && (Array.isArray(value.blocks) || (value.type === undefined && typeof value.key === 'string'));

function documentOf(sections: DisplaySection[], hadContent: boolean): DisplayDocument {
  const skipped = sections.reduce((sum, s) => sum + s.skipped, 0);
  const readable = sections.some((s) => s.blocks.length > 0 || s.title !== '');
  return { sections: readable ? sections : [], skipped, unreadable: hadContent && !readable };
}

/** A version of a brand book (`brand_book_versions.sections`): its sections in the order stored. */
export function readBook(value: unknown): DisplayDocument {
  if (!Array.isArray(value)) return { ...EMPTY_DOCUMENT, unreadable: value !== null && value !== undefined };
  return documentOf(value.map(readSection), value.length > 0);
}

/** The prose fields an analysis may carry instead of blocks, in the order they are shown. */
const PROSE_FIELDS = ['summary', 'text', 'body', 'content'] as const;

/**
 * Anything made of blocks, such as an analysis (`brand_analyses.content`), whatever its shape: a list of sections, a
 * list of blocks, `{ sections }`, `{ title?, blocks }`, or `{ title?, summary | text | body | content }` with plain
 * text. Content that is none of these reads as `unreadable`.
 */
export function readDocument(value: unknown): DisplayDocument {
  if (value === null || value === undefined) return EMPTY_DOCUMENT;
  if (typeof value === 'string') {
    const t = text(value);
    return t === null
      ? EMPTY_DOCUMENT
      : documentOf(
          [{ key: null, number: null, title: '', blocks: [{ type: 'paragraph', text: t }], skipped: 0 }],
          true,
        );
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return EMPTY_DOCUMENT;
    if (value.some(looksLikeSection)) return documentOf(value.map(readSection), true);
    return documentOf([{ key: null, number: null, title: '', ...readBlocks(value) }], true);
  }
  if (!isObject(value)) return { ...EMPTY_DOCUMENT, unreadable: true };
  if (Array.isArray(value.sections)) return documentOf(value.sections.map(readSection), true);
  const title = text(value.title) ?? '';
  if (Array.isArray(value.blocks))
    return documentOf([{ key: null, number: null, title, ...readBlocks(value.blocks) }], true);
  const prose: Block[] = PROSE_FIELDS.map((field) => text(value[field]))
    .filter((t): t is string => t !== null)
    .map((t) => ({ type: 'paragraph', text: t }));
  const hadContent = Object.keys(value).length > 0;
  return documentOf([{ key: null, number: null, title, blocks: prose, skipped: 0 }], hadContent);
}
