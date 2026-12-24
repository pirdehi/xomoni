import 'server-only';
// What each brand book page reads on the server (#543), after the brand book's access check: the book (making it, or
// reading it), its editor, its versions and one version, and its print view. The book's own page always opens: before
// the analyses it shows the book as an empty book, with the steps that fill it (#760). The others send the person
// where they belong first: before their analyses, the step they are on (the start page, the tests, which are the five
// while they are on (#680), the interview or the analyses); before their book has a version, the book's page; another
// person's version, or one that doesn't exist, the site's not-found page.
import { notFound, redirect } from 'next/navigation';
import {
  type BookPage,
  type ShownBook,
  type VersionsPage,
  loadBookPage,
  loadShownBook,
  loadVersion,
  loadVersions,
} from '../application/book';
import type { BrandFailure } from '../application/use-cases';
import { type BookSection, parseBook } from '../domain/blocks';
import type { BookRecord, BookVersion } from '../domain/book-versions';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { BRAND_ROUTES, bookVersionPath } from '../domain/routes';
import { type BookRequestDeps, bookRequestDeps, requireBookSession } from './book-access';
import type { PageData } from './pages';

/** What a book page says when the version shown can't be edited: it isn't in the blocks' shape. */
export const NOT_EDITABLE_MESSAGE =
  'This version of your brand book can’t be edited here. Read it or print it, or restore an earlier version.';

function couldNotLoad(page: string, failure: BrandFailure): PageData<never> {
  console.error(`brand: ${page} could not load`, failure.problem, failure.detail);
  return { ok: false, message: LOAD_FAILED_MESSAGE };
}

/**
 * `/book`: the way to create the book, the book being made with its sections' jobs, or the book to read. Before
 * the analyses, the book's outline (#760): the steps that fill it and its sections, each ready or waiting. It never
 * sends the person elsewhere, so *Brand Book* in the menus always opens it.
 */
export async function bookPageData(deps: BookRequestDeps = bookRequestDeps): Promise<PageData<BookPage>> {
  const { store, books } = await requireBookSession(BRAND_ROUTES.book, deps);
  const result = await loadBookPage(store, books, deps.dailyCalls(), await deps.results?.());
  if (!result.ok) return couldNotLoad('book', result);
  return { ok: true, data: result.value };
}

/** The book with the version it shows, once made; before that, the step the person is on or the book's page. */
async function shown(
  page: string,
  returnTo: string,
  deps: BookRequestDeps,
): Promise<PageData<{ book: BookRecord; version: BookVersion }>> {
  const { store, books } = await requireBookSession(returnTo, deps);
  const result = await loadShownBook(store, books, await deps.results?.());
  if (!result.ok) return couldNotLoad(page, result);
  const { step, book, current }: ShownBook = result.value;
  if (step !== null) redirect(step);
  if (!book || !current) redirect(BRAND_ROUTES.book);
  return { ok: true, data: { book, version: current } };
}

/** The editor: the book, the version it starts from, and its twenty sections as the blocks' rules read them. */
export async function bookEditorData(
  deps: BookRequestDeps = bookRequestDeps,
): Promise<PageData<{ book: BookRecord; version: BookVersion; sections: readonly BookSection[] }>> {
  const page = await shown('book editor', BRAND_ROUTES.bookEdit, deps);
  if (!page.ok) return page;
  const sections = parseBook(page.data.version.sections);
  if (!sections.ok) return { ok: false, message: NOT_EDITABLE_MESSAGE };
  return { ok: true, data: { ...page.data, sections: sections.value } };
}

/** The print view: the book and the version shown now. */
export async function bookPrintData(
  deps: BookRequestDeps = bookRequestDeps,
): Promise<PageData<{ book: BookRecord; version: BookVersion }>> {
  return shown('book print view', BRAND_ROUTES.bookPrint, deps);
}

/** The versions page: every version, newest first, and which one is shown. Before the book is made, its page. */
export async function bookVersionsData(deps: BookRequestDeps = bookRequestDeps): Promise<PageData<VersionsPage>> {
  const { store, books } = await requireBookSession(BRAND_ROUTES.bookVersions, deps);
  const result = await loadVersions(store, books, await deps.results?.());
  if (!result.ok) return couldNotLoad('book versions', result);
  if (result.value.step !== null) redirect(result.value.step);
  if (!result.value.book?.currentVersionId) redirect(BRAND_ROUTES.book);
  return { ok: true, data: result.value };
}

/** One version, read-only, and whether it is the one shown now; another person's, the not-found page. */
export async function bookVersionData(
  versionId: string,
  deps: BookRequestDeps = bookRequestDeps,
): Promise<PageData<{ book: BookRecord; version: BookVersion; current: boolean }>> {
  const { store, books } = await requireBookSession(bookVersionPath(versionId), deps);
  const result = await loadVersion(store, books, versionId, await deps.results?.());
  if (!result.ok) return couldNotLoad('book version', result);
  if (!result.value) notFound();
  const { step, book, version } = result.value;
  if (step !== null) redirect(step);
  if (!book || !version) redirect(BRAND_ROUTES.book);
  return { ok: true, data: { book, version, current: book.currentVersionId === version.id } };
}
