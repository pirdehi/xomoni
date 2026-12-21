// The brand book's addresses on xomoni.com (#541). Every one of them is behind the `BRAND_BOOK` switch and needs a
// session: signed out, a visitor goes to sign in and comes back. Since #765 they sit at the site's top level (`/cloud`,
// `/book`, `/journey`), not under `/brand`, whose old addresses redirect to them. Pure.
import { BRAND_PRIVACY_SECTION_ID } from './privacy';

/** The brand book's pages, each at the site's top level since #765 (`/brand/<page>` before). */
export const BRAND_ROUTES = {
  /**
   * Your journey (#565, #736; `/brand` until #765): the home a sign-in that asked for no page lands on while the brand
   * book is on, and the page My brand's menus start from.
   */
  journey: '/journey',
  /** The goal, role, career stage and consent. */
  start: '/start',
  /** The four tests: each one's state, date, results and retake. */
  tests: '/tests',
  /** The five tests of Phase 23 (#617), behind their own switch (`BRAND_TESTS_V2`): each one's level and progress. */
  testsV2: '/tests/v2',
  /** A synthetic sample of the five tests' pages, saving nothing (#617): for the founder's visual review. */
  testsV2Sample: '/tests/v2/sample',
  /** A synthetic sample of the five tests' results pages (#621), from made-up answers: for the founder's review. */
  testsV2SampleResults: '/tests/v2/sample/results',
  /** The brand AI's follow-up questions, once the four tests are done (#542). */
  interview: '/interview',
  /** The three analyses, each with every earlier one (#542). */
  analyses: '/analyses',
  /** The brand book (#543): made section by section, then read with its table of contents. */
  book: '/book',
  /** The brand book's block editor (#543). */
  bookEdit: '/book/edit',
  /** Every version of the brand book (#543). */
  bookVersions: '/book/versions',
  /** The brand book as A4 pages, to print or save as a PDF (#543). */
  bookPrint: '/book/print',
  /** Other people's view: the person's links for raters, who answered, and revoking one (#619). */
  raters: '/raters',
  /**
   * The brand coach's old page (#546): since Xomoni, the brand agent (#748), it opens the agent's window on the journey,
   * so a link or bookmark to it still leads somewhere.
   */
  coach: '/coach',
  /** Your journey with Xomoni's window open (#748): where the coach's old page sends, and links to the agent go. */
  xomoni: '/journey?xomoni=open',
  /** Calendar (#630): not built yet, so its page says what it will hold, and holds nothing. */
  calendar: '/calendar',
  /** Content (#630): not built yet, so its page says what it will hold, and holds nothing. */
  content: '/content',
  /**
   * Cloud (#696, #698): the person's Telegram Saved Messages, connected from their own browser behind two locks
   * (ADR-0069). The founder asked for it at `/cloud`, at the site's top level (#765).
   */
  cloud: '/cloud',
  /**
   * LinkedIn in *My Channels* (#676): its tools aren't built yet, so its page says they will live there, and holds
   * nothing. Under `/channels`, one of {@link BRAND_PAGE_ROOTS}, so the brand book's switch and session guard it as
   * they guard every brand page.
   */
  linkedin: '/channels/linkedin',
  /** Instagram in *My Channels* (#676): as LinkedIn, a page that says its tools will live there, and holds nothing. */
  instagram: '/channels/instagram',
  /** The privacy policy's section on the brand book. */
  privacy: `/privacy#${BRAND_PRIVACY_SECTION_ID}`,
} as const;

/**
 * The first segment of every brand page's address (#765): the address itself and everything under it is the brand
 * book's, behind its switch and a session. A new brand page at the top level adds its root here, to the proxy's
 * `matcher` (`src/proxy.ts`) and to auth's protected pages (`modules/auth/domain/routes.ts`); `proxy.test.ts` checks
 * all three agree.
 */
export const BRAND_PAGE_ROOTS: readonly string[] = [
  BRAND_ROUTES.journey,
  BRAND_ROUTES.start,
  BRAND_ROUTES.tests,
  BRAND_ROUTES.interview,
  BRAND_ROUTES.analyses,
  BRAND_ROUTES.book,
  BRAND_ROUTES.raters,
  BRAND_ROUTES.coach,
  BRAND_ROUTES.calendar,
  BRAND_ROUTES.content,
  BRAND_ROUTES.cloud,
  '/channels',
];

/** Where every brand page lived until #765; its addresses now redirect to the site's top level. */
export const OLD_BRAND_ROOT = '/brand';

/** One of `next.config.ts`'s redirects: `source` and `destination` in its path syntax, `permanent` for a 308. */
export interface BrandRedirect {
  readonly source: string;
  readonly destination: string;
  readonly permanent: true;
}

/**
 * The old addresses' redirects (#765), for `next.config.ts`: `/brand` to Your journey, and `/brand/<page>…` to
 * `/<page>…`, permanent (308), the query kept (Next.js passes it through). They run before the proxy, so the new
 * address is guarded as any other: a bookmark, an email or a link already sent leads where its page is now, and a
 * visitor the brand book isn't shown to still gets the site's 404 there.
 */
export function oldBrandRedirects(): readonly BrandRedirect[] {
  return [
    { source: OLD_BRAND_ROOT, destination: BRAND_ROUTES.journey, permanent: true },
    { source: `${OLD_BRAND_ROOT}/:path*`, destination: '/:path*', permanent: true },
  ];
}

/** The page that takes one session of a test. */
export function testPath(sessionId: string): string {
  return `${BRAND_ROUTES.tests}/${encodeURIComponent(sessionId)}`;
}

/** One of the five tests' pages (#617), by its key: the person's latest take of it, at its level. */
export function testV2Path(key: string): string {
  return `${BRAND_ROUTES.testsV2}/${encodeURIComponent(key)}`;
}

/** One of the five tests' results page (#621): the person's latest finished level of it. */
export function testV2ResultsPath(key: string): string {
  return `${testV2Path(key)}/results`;
}

/** The results page of one finished session. */
export function resultsPath(sessionId: string): string {
  return `${testPath(sessionId)}/results`;
}

/** The page that shows one analysis, read-only (#542). */
export function analysisPath(analysisId: string): string {
  return `${BRAND_ROUTES.analyses}/${encodeURIComponent(analysisId)}`;
}

/**
 * One section of the brand book on its page (#565): the book's address with the section's anchor, `section-<key>`, as
 * the reader (`ui/book-reader.tsx`, `sectionAnchor`) gives each section. The roadmap's milestones link to the visual
 * direction and the 90-day plan this way once the book is ready.
 */
export function bookSectionPath(sectionKey: string): string {
  return `${BRAND_ROUTES.book}#section-${encodeURIComponent(sectionKey)}`;
}

/** The page that shows one version of the brand book, read-only, with *Restore* (#543). */
export function bookVersionPath(versionId: string): string {
  return `${BRAND_ROUTES.bookVersions}/${encodeURIComponent(versionId)}`;
}

/** Whether `path` (a pathname, without query) is a brand book page: a {@link BRAND_PAGE_ROOTS} or under one. */
export function isBrandPath(path: string): boolean {
  return BRAND_PAGE_ROOTS.some((root) => path === root || path.startsWith(`${root}/`));
}
