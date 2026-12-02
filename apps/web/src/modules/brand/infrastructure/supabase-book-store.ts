import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@xomoni/db';
import type { BookStore } from '../application/book-ports';
import { isBookSectionKey } from '../domain/book';
import { DEFAULT_BOOK_TITLE } from '../domain/book-editor';
import {
  type SectionJob,
  SECTION_JOB_STATUSES,
  type SectionJobStatus,
  isSectionError,
} from '../domain/book-generation';
import { type BookRecord, isBookSource } from '../domain/book-versions';
import { BrandError, type BrandProblem } from '../domain/problems';
import { problemOfDbError } from './supabase-brand-store';

type Client = SupabaseClient<Database>;

/** What a Supabase call fails with: Postgres's code, message and hint (the database's own reason code). */
interface DbError {
  readonly message: string;
  readonly code?: string;
  readonly hint?: string | null;
}

/** The most versions the versions page lists: years of edits. */
const MAX_VERSIONS = 500;

/**
 * The problem behind a database error from the book's functions and tables (#543):
 * - `P0002` (no data found), `22P02` (an id that can't be one): a book, version or section job that isn't the person's
 *   or doesn't exist, `no_book`;
 * - the hint `sections_pending`: the book has sections still to make;
 * - the hints `invalid_book` and `invalid_section`, and `23514` (a check, such as the title's length): content that
 *   doesn't fit, `invalid_book`;
 * - the hint `bad_transition`: a section's job changed meanwhile (made by another tab), `busy`;
 * - anything else as the brand store reads it (`42501`, signed out), or failed.
 */
export function problemOfBookError(error: DbError): BrandProblem {
  if (error.code === 'P0002' || error.code === '22P02') return 'no_book';
  if (error.hint === 'sections_pending') return 'sections_pending';
  if (error.hint === 'invalid_book' || error.hint === 'invalid_section' || error.code === '23514')
    return 'invalid_book';
  if (error.hint === 'bad_transition') return 'busy';
  const problem = problemOfDbError(error);
  return problem === 'not_found' ? 'no_book' : problem;
}

function fail(what: string, error: DbError): never {
  throw new BrandError(problemOfBookError(error), `${what}: ${error.message}`);
}

/** A row of `brand_books`. */
interface BookRow {
  readonly id: string;
  readonly title: string;
  readonly current_version_id: string | null;
  readonly created_at: string;
}

const bookOf = (row: BookRow): BookRecord => ({
  id: row.id,
  title: row.title,
  currentVersionId: row.current_version_id,
  createdAt: row.created_at,
});

const BOOK_COLUMNS = 'id, title, current_version_id, created_at';

/** A job's status as stored; one this version doesn't know reads as queued, so it is made again. */
const statusOf = (value: string): SectionJobStatus =>
  (SECTION_JOB_STATUSES as readonly string[]).includes(value) ? (value as SectionJobStatus) : 'queued';

/**
 * The brand book's store on Supabase (#543), as the signed-in person. Books, section jobs and versions are read from
 * their tables, where Row Level Security gives each person only their own; a new book and its title are written
 * directly (the only columns a person may write); everything else goes through the database's `brand_*` functions,
 * which check the owner, the content and the limits again, and record the event and the stage.
 */
export function createSupabaseBookStore(supabase: Client): BookStore {
  return {
    async latestBook() {
      const { data, error } = await supabase
        .from('brand_books')
        .select(BOOK_COLUMNS)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) fail('brand_books', error);
      return data ? bookOf(data) : null;
    },

    async createBook() {
      const { data, error } = await supabase
        .from('brand_books')
        .insert({ title: DEFAULT_BOOK_TITLE })
        .select(BOOK_COLUMNS)
        .single();
      if (error) fail('brand_books', error);
      return bookOf(data);
    },

    async queueBook(bookId) {
      const { error } = await supabase.rpc('brand_queue_book', { book_id: bookId });
      if (error) fail('brand_queue_book', error);
    },

    async jobs(bookId) {
      const { data, error } = await supabase
        .from('brand_book_sections_jobs')
        .select('section_key, status, attempts, error, updated_at')
        .eq('book_id', bookId);
      if (error) fail('brand_book_sections_jobs', error);
      return data.flatMap((row): SectionJob[] =>
        isBookSectionKey(row.section_key)
          ? [
              {
                key: row.section_key,
                status: statusOf(row.status),
                attempts: row.attempts,
                error: row.error === null ? null : isSectionError(row.error) ? row.error : 'failed',
                updatedAt: row.updated_at,
              },
            ]
          : [],
      );
    },

    async writtenSections(bookId) {
      const { data, error } = await supabase
        .from('brand_book_sections_jobs')
        .select('section_key, section')
        .eq('book_id', bookId)
        .eq('status', 'done');
      if (error) fail('brand_book_sections_jobs', error);
      return data.map((row) => ({ key: row.section_key, section: row.section }));
    },

    async startSection(bookId, key) {
      const { error } = await supabase.rpc('brand_update_section_job', {
        book_id: bookId,
        section_key: key,
        status: 'running',
      });
      if (error) fail('brand_update_section_job', error);
    },

    async finishSection(bookId, key, section) {
      const { error } = await supabase.rpc('brand_update_section_job', {
        book_id: bookId,
        section_key: key,
        status: 'done',
        section: section as unknown as Json,
      });
      if (error) fail('brand_update_section_job', error);
    },

    async failSection(bookId, key, why) {
      const { error } = await supabase.rpc('brand_update_section_job', {
        book_id: bookId,
        section_key: key,
        status: 'failed',
        error: why,
      });
      if (error) fail('brand_update_section_job', error);
    },

    async finishBook(bookId) {
      const { data, error } = await supabase.rpc('brand_finish_book', { book_id: bookId });
      if (error) fail('brand_finish_book', error);
      return data;
    },

    async versions(bookId) {
      const { data, error } = await supabase
        .from('brand_book_versions')
        .select('id, source, created_at')
        .eq('book_id', bookId)
        .order('created_at', { ascending: false })
        .limit(MAX_VERSIONS);
      if (error) fail('brand_book_versions', error);
      return data.flatMap((row) =>
        isBookSource(row.source) ? [{ id: row.id, source: row.source, createdAt: row.created_at }] : [],
      );
    },

    async version(versionId) {
      const { data, error } = await supabase
        .from('brand_book_versions')
        .select('id, book_id, source, sections, created_at')
        .eq('id', versionId)
        .maybeSingle();
      if (error) {
        // An id that isn't a uuid can't name a version.
        if (error.code === '22P02') return null;
        fail('brand_book_versions', error);
      }
      if (!data || !isBookSource(data.source)) return null;
      return {
        id: data.id,
        bookId: data.book_id,
        source: data.source,
        createdAt: data.created_at,
        sections: data.sections,
      };
    },

    async saveVersion(bookId, sections) {
      const { data, error } = await supabase.rpc('brand_save_book_version', {
        book_id: bookId,
        sections: sections as unknown as Json,
      });
      if (error) fail('brand_save_book_version', error);
      return data;
    },

    async restoreVersion(versionId) {
      const { data, error } = await supabase.rpc('brand_restore_book_version', { version_id: versionId });
      if (error) fail('brand_restore_book_version', error);
      return data;
    },

    async rename(bookId, title) {
      const { data, error } = await supabase.from('brand_books').update({ title }).eq('id', bookId).select('id');
      if (error) fail('brand_books', error);
      // Row Level Security leaves another person's book untouched, silently: no row came back.
      if (data.length === 0) throw new BrandError('no_book', 'brand_books: no book of the person’s to rename');
    },

    async recordExport(bookId, versionId) {
      const { error } = await supabase.rpc('brand_record_event', {
        kind: 'book_exported',
        detail: { book_id: bookId, version_id: versionId },
      });
      if (error) fail('brand_record_event', error);
    },

    async aiCallsToday() {
      const { data, error } = await supabase.rpc('brand_ai_calls_today');
      if (error) fail('brand_ai_calls_today', error);
      if (typeof data !== 'number' || !Number.isFinite(data))
        throw new BrandError('failed', 'brand_ai_calls_today: not a number');
      return data;
    },
  };
}
