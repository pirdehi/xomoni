import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { describe, expect, it, vi } from 'vitest';
import { fakeBrandStore } from '@test/fakes/brand';
import {
  ANALYSED_PROFILE,
  MADE_BOOK,
  VERSIONS,
  VERSION_LIST,
  analysedStore,
  fakeBookDeps,
  fakeBookStore,
  madeBookStore,
  version,
} from '@test/fakes/brand-book';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import {
  NOT_EDITABLE_MESSAGE,
  bookEditorData,
  bookPageData,
  bookPrintData,
  bookVersionData,
  bookVersionsData,
} from './book-pages';

const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

const at = (stage: string) => fakeBrandStore({ profile: () => Promise.resolve({ ...ANALYSED_PROFILE, stage }) });

/** Every page's data function, with the address a signed-out visitor comes back to. */
const PAGES = [
  ['book', (deps: ReturnType<typeof fakeBookDeps>) => bookPageData(deps), '/brand/book'],
  ['editor', (deps: ReturnType<typeof fakeBookDeps>) => bookEditorData(deps), '/brand/book/edit'],
  ['print', (deps: ReturnType<typeof fakeBookDeps>) => bookPrintData(deps), '/brand/book/print'],
  ['versions', (deps: ReturnType<typeof fakeBookDeps>) => bookVersionsData(deps), '/brand/book/versions'],
  [
    'version',
    (deps: ReturnType<typeof fakeBookDeps>) => bookVersionData(VERSIONS.generated, deps),
    `/brand/book/versions/${VERSIONS.generated}`,
  ],
] as const;

describe('every brand book page (#543)', () => {
  it.each(PAGES)('the %s page is the 404 while the brand book is off', async (_, read) => {
    const deps = fakeBookDeps({ active: vi.fn(() => Promise.resolve(false)) });
    expect(await redirectOf(read(deps))).toBe('not-found');
    expect(deps.requireViewer).not.toHaveBeenCalled();
  });

  it.each(PAGES)('the %s page needs a session, and comes back after signing in', async (_, read, path) => {
    const deps = fakeBookDeps({
      requireViewer: vi.fn((returnTo: string) => Promise.reject(new NavigationThrow(`/login?next=${returnTo}`))),
    });
    expect(await redirectOf(read(deps))).toBe(`/login?next=${path}`);
    expect(deps.books).not.toHaveBeenCalled();
  });

  it.each(PAGES)('the %s page sends a person to the step they are on before their analyses', async (_, read) => {
    expect(await redirectOf(read(fakeBookDeps({}, at('tested'), madeBookStore())))).toBe('/brand/interview');
    expect(await redirectOf(read(fakeBookDeps({}, at('started'), madeBookStore())))).toBe('/brand/tests');
    expect(
      await redirectOf(
        read(fakeBookDeps({}, fakeBrandStore({ profile: () => Promise.resolve(null) }), madeBookStore())),
      ),
    ).toBe('/brand/start');
  });

  it.each(PAGES)('the %s page sends a person to the five tests while they are on (#680)', async (_, read) => {
    // None of the five has a finished level yet.
    const on = { results: vi.fn(() => Promise.resolve({ resultInput: vi.fn(() => Promise.resolve(null)) })) };
    expect(await redirectOf(read(fakeBookDeps(on, at('started'), madeBookStore())))).toBe('/brand/tests/v2');
    expect(await redirectOf(read(fakeBookDeps(on, at('tested'), madeBookStore())))).toBe('/brand/interview');
    // Off or a sample: no store, the four's page as before.
    const off = { results: vi.fn(() => Promise.resolve(undefined)) };
    expect(await redirectOf(read(fakeBookDeps(off, at('started'), madeBookStore())))).toBe('/brand/tests');
  });

  it.each(PAGES)('the %s page says calmly when it couldn’t read', async (_, read) => {
    const books = fakeBookStore({ latestBook: vi.fn(() => Promise.reject(new Error('down'))) });
    expect(await read(fakeBookDeps({}, analysedStore(), books))).toEqual({ ok: false, message: LOAD_FAILED_MESSAGE });
    expect(error).toHaveBeenCalled();
  });
});

describe('bookPageData (#543)', () => {
  it('has the way to create the book, with the day’s requests left', async () => {
    const books = fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) });
    const deps = fakeBookDeps({ dailyCalls: vi.fn(() => 30) }, analysedStore(), books);
    expect(await bookPageData(deps)).toMatchObject({ ok: true, data: { book: null, jobs: [], callsLeft: 26 } });
  });

  it('has the book being made with its jobs, or the made book with its version', async () => {
    const making = await bookPageData(fakeBookDeps({}, analysedStore(), fakeBookStore({}, 4)));
    expect(making.ok && making.data.jobs).toHaveLength(20);
    expect(await bookPageData(fakeBookDeps({}, analysedStore(), madeBookStore()))).toMatchObject({
      ok: true,
      data: { book: MADE_BOOK, current: { id: VERSIONS.generated } },
    });
  });
});

describe('bookEditorData and bookPrintData (#543)', () => {
  it('have the made book and the version shown, the editor its sections checked', async () => {
    const editor = await bookEditorData(fakeBookDeps({}, analysedStore(), madeBookStore()));
    expect(editor).toMatchObject({ ok: true, data: { book: MADE_BOOK, version: { id: VERSIONS.generated } } });
    expect(editor.ok && editor.data.sections).toHaveLength(20);
    expect(await bookPrintData(fakeBookDeps({}, analysedStore(), madeBookStore()))).toMatchObject({
      ok: true,
      data: { book: MADE_BOOK, version: { id: VERSIONS.generated } },
    });
  });

  it('send a person whose book isn’t made yet to the book’s page', async () => {
    expect(await redirectOf(bookEditorData(fakeBookDeps({}, analysedStore(), fakeBookStore())))).toBe('/brand/book');
    expect(await redirectOf(bookPrintData(fakeBookDeps({}, analysedStore(), fakeBookStore())))).toBe('/brand/book');
    const none = fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) });
    expect(await redirectOf(bookEditorData(fakeBookDeps({}, analysedStore(), none)))).toBe('/brand/book');
  });

  it('say so when the version shown can’t be edited', async () => {
    const books = madeBookStore({
      version: vi.fn(() => Promise.resolve(version(VERSIONS.generated, { sections: [{}] }))),
    });
    expect(await bookEditorData(fakeBookDeps({}, analysedStore(), books))).toEqual({
      ok: false,
      message: NOT_EDITABLE_MESSAGE,
    });
  });
});

describe('bookVersionsData and bookVersionData (#543)', () => {
  it('list the versions, and show one with whether it is shown now', async () => {
    expect(await bookVersionsData(fakeBookDeps({}, analysedStore(), madeBookStore()))).toMatchObject({
      ok: true,
      data: { versions: VERSION_LIST },
    });
    expect(await bookVersionData(VERSIONS.generated, fakeBookDeps({}, analysedStore(), madeBookStore()))).toMatchObject(
      {
        ok: true,
        data: { version: { id: VERSIONS.generated }, current: true },
      },
    );
    expect(await bookVersionData(VERSIONS.edited, fakeBookDeps({}, analysedStore(), madeBookStore()))).toMatchObject({
      data: { current: false },
    });
  });

  it('send a person with no book to the book’s page', async () => {
    const none = fakeBookStore({ latestBook: vi.fn(() => Promise.resolve(null)) });
    expect(await redirectOf(bookVersionsData(fakeBookDeps({}, analysedStore(), none)))).toBe('/brand/book');
    expect(await redirectOf(bookVersionData(VERSIONS.generated, fakeBookDeps({}, analysedStore(), none)))).toBe(
      '/brand/book',
    );
    expect(await redirectOf(bookVersionsData(fakeBookDeps({}, analysedStore(), fakeBookStore())))).toBe('/brand/book');
  });

  it('show the not-found page for another person’s version, or one that doesn’t exist', async () => {
    expect(await redirectOf(bookVersionData(VERSIONS.other, fakeBookDeps({}, analysedStore(), madeBookStore())))).toBe(
      'not-found',
    );
    expect(await redirectOf(bookVersionData('../../etc', fakeBookDeps({}, analysedStore(), madeBookStore())))).toBe(
      'not-found',
    );
  });
});
