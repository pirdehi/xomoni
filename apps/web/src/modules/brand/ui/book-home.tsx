'use client';
// /brand/book (#543): the book being made (`book-maker.tsx`) until it has a version, then the book to read
// (`book-reader.tsx`). The server reads which it is; a reload after the book is made shows the reader.
import type { SectionJob } from '../domain/book-generation';
import type { BookRecord, BookVersion } from '../domain/book-versions';
import { BookMaker } from './book-maker';
import { BookReader } from './book-reader';

/** The brand book's page: making it, or reading it once made. */
export function BookHome({
  book,
  jobs,
  current,
  callsLeft,
}: {
  book: BookRecord | null;
  jobs: readonly SectionJob[];
  current: BookVersion | null;
  callsLeft: number | null;
}) {
  if (book && current) return <BookReader book={book} version={current} />;
  // Keyed by the book, so a new book starts its own making.
  return <BookMaker key={book?.id ?? 'new'} book={book} jobs={jobs} callsLeft={callsLeft} />;
}
