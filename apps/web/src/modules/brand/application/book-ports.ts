import type { BookSectionKey } from '../domain/book';
import type { SectionError, SectionInput, SectionJob, WrittenSection } from '../domain/book-generation';
import type { BookRecord, BookVersion, BookVersionSummary } from '../domain/book-versions';
import type { BookSection } from '../domain/blocks';
import type { AiOutcome } from './ports';

/**
 * A person's brand books (#543), read and written as the signed-in person: their books (Row Level Security gives each
 * person only their own), each section's job and every version. Every write Xomoni makes goes through the database's
 * `brand_*` functions, which check the owner, the shape and the limits again and record the event and the stage; the
 * person writes directly only a new book and its title. A call that fails throws a `BrandError` with its problem:
 * `no_book` for a book or version that isn't theirs or doesn't exist.
 */
export interface BookStore {
  /** The person's latest book, or null before the first. */
  latestBook(): Promise<BookRecord | null>;
  /** Starts a new book with the default title (`brand_books`); the book. */
  createBook(): Promise<BookRecord>;
  /** Queues the book's twenty sections, none tried (`brand_queue_book`). */
  queueBook(bookId: string): Promise<void>;
  /** The book's section jobs, without their sections. */
  jobs(bookId: string): Promise<SectionJob[]>;
  /** The sections done so far, with their content as stored. */
  writtenSections(bookId: string): Promise<WrittenSection[]>;
  /** Starts one section's job, counting an attempt (`brand_update_section_job`, `running`). */
  startSection(bookId: string, key: BookSectionKey): Promise<void>;
  /** Keeps a running section's content, which the database checks again (`done`). */
  finishSection(bookId: string, key: BookSectionKey, section: BookSection): Promise<void>;
  /** Records why a running section failed, as a code (`failed`). */
  failSection(bookId: string, key: BookSectionKey, error: SectionError): Promise<void>;
  /** Puts the twenty sections together as the first version, `generated` (`brand_finish_book`); its id. */
  finishBook(bookId: string): Promise<string>;
  /** Every version of the book, without its sections. */
  versions(bookId: string): Promise<BookVersionSummary[]>;
  /** One version whole, or null when there is no such version of the person's. */
  version(versionId: string): Promise<BookVersion | null>;
  /** Saves the person's edit as a new version, `edited` (`brand_save_book_version`); its id. */
  saveVersion(bookId: string, sections: readonly BookSection[]): Promise<string>;
  /** Restores an older version as a new one, `restored` (`brand_restore_book_version`); its id. */
  restoreVersion(versionId: string): Promise<string>;
  /** Renames the book: the person's own title, never sent to the brand AI. */
  rename(bookId: string, title: string): Promise<void>;
  /** Records that the person printed or saved the book as a PDF (`brand_record_event('book_exported')`). */
  recordExport(bookId: string, versionId: string): Promise<void>;
  /** How many brand AI calls the person made today, as the gateway's budget counts them (`brand_ai_calls_today`). */
  aiCallsToday(): Promise<number>;
}

/** Xomoni's brand AI as the brand book uses it (#543): one section from the person's data, as the gateway checked it. */
export interface BookAi {
  /** The section `key`, or the gateway's failure kind; never the model's words. */
  section(key: BookSectionKey, input: SectionInput): Promise<AiOutcome<unknown>>;
}
