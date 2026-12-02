// A brand book and its versions (#543), as the pages read them: the book (its title and the version shown), and every
// version kept: generated, edited by the person, or an older one restored as a new one, so nothing is ever lost.
// Pure.
import type { Block } from './blocks';
import { isBookSectionKey } from './book';

/** Where a version came from, as `brand_book_versions.source` stores it. */
export const BOOK_SOURCES = ['generated', 'edited', 'restored'] as const;

/** One version's source. */
export type BookSource = (typeof BOOK_SOURCES)[number];

/** Whether `value` names a version's source. */
export function isBookSource(value: unknown): value is BookSource {
  return typeof value === 'string' && (BOOK_SOURCES as readonly string[]).includes(value);
}

/** What each source says on the versions page. */
export const SOURCE_LABELS: Readonly<Record<BookSource, string>> = {
  generated: 'Made by the brand AI',
  edited: 'Edited by you',
  restored: 'Restored from an earlier version',
};

/** A person's brand book: its id, its title, the version it shows (null while it is being made), and when it began. */
export interface BookRecord {
  readonly id: string;
  /** The person's own title: never sent to the brand AI. */
  readonly title: string;
  readonly currentVersionId: string | null;
  readonly createdAt: string;
}

/** One version, as the list reads it: without its sections. */
export interface BookVersionSummary {
  readonly id: string;
  readonly source: BookSource;
  readonly createdAt: string;
}

/** One version whole: its sections as stored, which the renderer reads leniently and the editor checks strictly. */
export interface BookVersion extends BookVersionSummary {
  readonly bookId: string;
  readonly sections: unknown;
}

/** Newest first; one of the same time by id, so the order is stable. */
export function newestFirst(versions: readonly BookVersionSummary[]): BookVersionSummary[] {
  return [...versions].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

/** The text of a version's cover heading, which is the name the person puts on their book; null when there is none. */
export function coverName(sections: unknown): string | null {
  if (!Array.isArray(sections)) return null;
  const cover = (sections as unknown[]).find(
    (section) =>
      typeof section === 'object' &&
      section !== null &&
      isBookSectionKey((section as Record<string, unknown>).key) &&
      (section as Record<string, unknown>).key === 'cover',
  ) as { blocks?: unknown } | undefined;
  const blocks = Array.isArray(cover?.blocks) ? (cover.blocks as Partial<Block>[]) : [];
  const heading = blocks.find((block) => block.type === 'heading');
  const text = heading && 'text' in heading ? heading.text : undefined;
  return typeof text === 'string' && text.trim() !== '' ? text : null;
}
