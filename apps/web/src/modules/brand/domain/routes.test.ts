import { describe, expect, it } from 'vitest';
import {
  BRAND_ROUTES,
  analysisPath,
  bookSectionPath,
  bookVersionPath,
  isBrandPath,
  resultsPath,
  testPath,
  testV2Path,
  testV2ResultsPath,
} from './routes';

describe('the brand book’s addresses (#541)', () => {
  it('builds a test’s page and its results from the session’s id, encoded', () => {
    expect(testPath('abc')).toBe('/brand/tests/abc');
    expect(resultsPath('abc')).toBe('/brand/tests/abc/results');
    expect(testPath('a/b?c')).toBe('/brand/tests/a%2Fb%3Fc');
  });

  it('builds one of the five tests’ results pages from its key, encoded, and the sample’s (#621)', () => {
    expect(testV2ResultsPath('personality')).toBe('/brand/tests/v2/personality/results');
    expect(testV2ResultsPath('a/b?c')).toBe('/brand/tests/v2/a%2Fb%3Fc/results');
    expect(BRAND_ROUTES.testsV2SampleResults).toBe('/brand/tests/v2/sample/results');
    expect(isBrandPath(testV2ResultsPath('values-why'))).toBe(true);
  });

  it('builds an analysis’s page from its id, encoded (#542)', () => {
    expect(BRAND_ROUTES.interview).toBe('/brand/interview');
    expect(BRAND_ROUTES.analyses).toBe('/brand/analyses');
    expect(analysisPath('abc')).toBe('/brand/analyses/abc');
    expect(analysisPath('a/b?c')).toBe('/brand/analyses/a%2Fb%3Fc');
  });

  it('links one section of the book by its anchor, encoded (#565)', () => {
    expect(bookSectionPath('visual')).toBe('/brand/book#section-visual');
    expect(bookSectionPath('plan-90')).toBe('/brand/book#section-plan-90');
    expect(bookSectionPath('a b#c')).toBe('/brand/book#section-a%20b%23c');
    expect(isBrandPath(bookSectionPath('visual').split('#')[0] ?? '')).toBe(true);
  });

  it('knows every brand page and nothing else', () => {
    for (const path of [
      BRAND_ROUTES.root,
      BRAND_ROUTES.start,
      BRAND_ROUTES.tests,
      resultsPath('x'),
      BRAND_ROUTES.interview,
      BRAND_ROUTES.analyses,
      analysisPath('x'),
      BRAND_ROUTES.coach,
    ])
      expect(isBrandPath(path), path).toBe(true);
    for (const path of ['/brands', '/branding/start', '/', '/dashboard/brand'])
      expect(isBrandPath(path), path).toBe(false);
  });

  it('names the later tasks’ pages, every one under the brand book’s prefix (#544)', () => {
    expect([BRAND_ROUTES.interview, BRAND_ROUTES.analyses, BRAND_ROUTES.book, BRAND_ROUTES.coach]).toEqual([
      '/brand/interview',
      '/brand/analyses',
      '/brand/book',
      '/brand/coach',
    ]);
    for (const path of [BRAND_ROUTES.interview, BRAND_ROUTES.analyses, BRAND_ROUTES.book, BRAND_ROUTES.coach])
      expect(isBrandPath(path), path).toBe(true);
  });

  it('keeps the person’s raters among the brand pages, and a rater’s link outside them (#619)', () => {
    expect(BRAND_ROUTES.raters).toBe('/brand/raters');
    expect(isBrandPath(BRAND_ROUTES.raters)).toBe(true);
    expect(isBrandPath('/rate/abc')).toBe(false);
  });

  it('puts My Calendar and My Content, which are coming, and My Cloud under the brand book’s prefix and its switch (#630, #698)', () => {
    const places = [BRAND_ROUTES.calendar, BRAND_ROUTES.content, BRAND_ROUTES.cloud];
    expect(places).toEqual(['/brand/calendar', '/brand/content', '/brand/cloud']);
    for (const path of places) expect(isBrandPath(path), path).toBe(true);
  });

  it('puts LinkedIn and Instagram, the channels coming, under the brand book’s prefix and its switch (#676)', () => {
    expect([BRAND_ROUTES.linkedin, BRAND_ROUTES.instagram]).toEqual([
      '/brand/channels/linkedin',
      '/brand/channels/instagram',
    ]);
    for (const path of [BRAND_ROUTES.linkedin, BRAND_ROUTES.instagram]) expect(isBrandPath(path), path).toBe(true);
    // A look-alike outside the prefix is not guarded as a brand page.
    expect(isBrandPath('/brandchannels/linkedin')).toBe(false);
  });

  it('points to the privacy policy’s section on the brand book', () => {
    expect(BRAND_ROUTES.privacy).toBe('/privacy#brand-book');
  });
});

describe('the brand book’s addresses (#543)', () => {
  it('has the book, its editor, its versions and its print view, and one version by its id, encoded', () => {
    expect(BRAND_ROUTES.book).toBe('/brand/book');
    expect(BRAND_ROUTES.bookEdit).toBe('/brand/book/edit');
    expect(BRAND_ROUTES.bookVersions).toBe('/brand/book/versions');
    expect(BRAND_ROUTES.bookPrint).toBe('/brand/book/print');
    expect(bookVersionPath('abc')).toBe('/brand/book/versions/abc');
    expect(bookVersionPath('a/b?c')).toBe('/brand/book/versions/a%2Fb%3Fc');
    for (const path of [BRAND_ROUTES.book, BRAND_ROUTES.bookEdit, BRAND_ROUTES.bookPrint, bookVersionPath('x')])
      expect(isBrandPath(path), path).toBe(true);
  });
});

describe('the five tests’ addresses (#617)', () => {
  it('has the overview, the sample, and one test by its key, under the four tests’ place', () => {
    expect(BRAND_ROUTES.testsV2).toBe('/brand/tests/v2');
    expect(BRAND_ROUTES.testsV2Sample).toBe('/brand/tests/v2/sample');
    expect(testV2Path('values-why')).toBe('/brand/tests/v2/values-why');
    expect(testV2Path('a/b')).toBe('/brand/tests/v2/a%2Fb');
  });
});
