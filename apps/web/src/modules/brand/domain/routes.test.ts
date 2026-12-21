import { describe, expect, it } from 'vitest';
import {
  BRAND_PAGE_ROOTS,
  BRAND_ROUTES,
  OLD_BRAND_ROOT,
  analysisPath,
  bookSectionPath,
  bookVersionPath,
  isBrandPath,
  oldBrandRedirects,
  resultsPath,
  testPath,
  testV2Path,
  testV2ResultsPath,
} from './routes';

describe('the brand book’s addresses (#541)', () => {
  it('builds a test’s page and its results from the session’s id, encoded', () => {
    expect(testPath('abc')).toBe('/tests/abc');
    expect(resultsPath('abc')).toBe('/tests/abc/results');
    expect(testPath('a/b?c')).toBe('/tests/a%2Fb%3Fc');
  });

  it('builds one of the five tests’ results pages from its key, encoded, and the sample’s (#621)', () => {
    expect(testV2ResultsPath('personality')).toBe('/tests/v2/personality/results');
    expect(testV2ResultsPath('a/b?c')).toBe('/tests/v2/a%2Fb%3Fc/results');
    expect(BRAND_ROUTES.testsV2SampleResults).toBe('/tests/v2/sample/results');
    expect(isBrandPath(testV2ResultsPath('values-why'))).toBe(true);
  });

  it('builds an analysis’s page from its id, encoded (#542)', () => {
    expect(BRAND_ROUTES.interview).toBe('/interview');
    expect(BRAND_ROUTES.analyses).toBe('/analyses');
    expect(analysisPath('abc')).toBe('/analyses/abc');
    expect(analysisPath('a/b?c')).toBe('/analyses/a%2Fb%3Fc');
  });

  it('links one section of the book by its anchor, encoded (#565)', () => {
    expect(bookSectionPath('visual')).toBe('/book#section-visual');
    expect(bookSectionPath('plan-90')).toBe('/book#section-plan-90');
    expect(bookSectionPath('a b#c')).toBe('/book#section-a%20b%23c');
    expect(isBrandPath(bookSectionPath('visual').split('#')[0] ?? '')).toBe(true);
  });

  it('knows every brand page and nothing else', () => {
    for (const path of [
      BRAND_ROUTES.journey,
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
      '/interview',
      '/analyses',
      '/book',
      '/coach',
    ]);
    for (const path of [BRAND_ROUTES.interview, BRAND_ROUTES.analyses, BRAND_ROUTES.book, BRAND_ROUTES.coach])
      expect(isBrandPath(path), path).toBe(true);
  });

  it('keeps the person’s raters among the brand pages, and a rater’s link outside them (#619)', () => {
    expect(BRAND_ROUTES.raters).toBe('/raters');
    expect(isBrandPath(BRAND_ROUTES.raters)).toBe(true);
    expect(isBrandPath('/rate/abc')).toBe(false);
  });

  it('puts Calendar and Content, which are coming, and Cloud under the brand book’s prefix and its switch (#630, #698)', () => {
    const places = [BRAND_ROUTES.calendar, BRAND_ROUTES.content, BRAND_ROUTES.cloud];
    expect(places).toEqual(['/calendar', '/content', '/cloud']);
    for (const path of places) expect(isBrandPath(path), path).toBe(true);
  });

  it('puts LinkedIn and Instagram, the channels coming, under the brand book’s prefix and its switch (#676)', () => {
    expect([BRAND_ROUTES.linkedin, BRAND_ROUTES.instagram]).toEqual(['/channels/linkedin', '/channels/instagram']);
    for (const path of [BRAND_ROUTES.linkedin, BRAND_ROUTES.instagram]) expect(isBrandPath(path), path).toBe(true);
    // A look-alike outside the root is not guarded as a brand page.
    expect(isBrandPath('/channelsx/linkedin')).toBe(false);
  });

  it('points to the privacy policy’s section on the brand book', () => {
    expect(BRAND_ROUTES.privacy).toBe('/privacy#brand-book');
  });
});

describe('the brand book’s addresses (#543)', () => {
  it('has the book, its editor, its versions and its print view, and one version by its id, encoded', () => {
    expect(BRAND_ROUTES.book).toBe('/book');
    expect(BRAND_ROUTES.bookEdit).toBe('/book/edit');
    expect(BRAND_ROUTES.bookVersions).toBe('/book/versions');
    expect(BRAND_ROUTES.bookPrint).toBe('/book/print');
    expect(bookVersionPath('abc')).toBe('/book/versions/abc');
    expect(bookVersionPath('a/b?c')).toBe('/book/versions/a%2Fb%3Fc');
    for (const path of [BRAND_ROUTES.book, BRAND_ROUTES.bookEdit, BRAND_ROUTES.bookPrint, bookVersionPath('x')])
      expect(isBrandPath(path), path).toBe(true);
  });
});

describe('the five tests’ addresses (#617)', () => {
  it('has the overview, the sample, and one test by its key, under the four tests’ place', () => {
    expect(BRAND_ROUTES.testsV2).toBe('/tests/v2');
    expect(BRAND_ROUTES.testsV2Sample).toBe('/tests/v2/sample');
    expect(testV2Path('values-why')).toBe('/tests/v2/values-why');
    expect(testV2Path('a/b')).toBe('/tests/v2/a%2Fb');
  });
});

describe('the brand pages at the site’s top level (#765)', () => {
  it('puts Cloud at /cloud and Your journey at /journey, never under /brand', () => {
    expect(BRAND_ROUTES.cloud).toBe('/cloud');
    expect(BRAND_ROUTES.journey).toBe('/journey');
    expect(BRAND_ROUTES.xomoni).toBe('/journey?xomoni=open');
    for (const path of Object.values(BRAND_ROUTES)) expect(path.startsWith(`${OLD_BRAND_ROOT}/`), path).toBe(false);
  });

  it('roots every brand page in one of its first segments, and each root is one segment', () => {
    for (const root of BRAND_PAGE_ROOTS) expect(root, root).toMatch(/^\/[a-z]+$/);
    expect(new Set(BRAND_PAGE_ROOTS).size).toBe(BRAND_PAGE_ROOTS.length);
    for (const path of Object.values(BRAND_ROUTES)) {
      if (path.startsWith('/privacy')) continue;
      const pathname = path.split('?')[0] ?? path;
      expect(isBrandPath(pathname), path).toBe(true);
    }
  });

  it('keeps the rest of the site, and the old addresses, out of the brand pages', () => {
    for (const path of ['/', '/brand', '/brand/cloud', '/pricing', '/rate/abc', '/dashboard', '/product', '/journeys'])
      expect(isBrandPath(path), path).toBe(false);
  });

  it('redirects /brand to Your journey and every /brand/<page> to /<page>, permanently', () => {
    expect(oldBrandRedirects()).toEqual([
      { source: '/brand', destination: '/journey', permanent: true },
      { source: '/brand/:path*', destination: '/:path*', permanent: true },
    ]);
  });
});
