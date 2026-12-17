// The brand book's addresses on xomoni.com (#541). Every one of them is behind the `BRAND_BOOK` switch and needs a
// session: signed out, a visitor goes to sign in and comes back. Pure.
import { BRAND_PRIVACY_SECTION_ID } from './privacy';

/** The brand book's pages. */
export const BRAND_ROUTES = {
  /**
   * Every brand page is under this prefix; the page itself is the brand roadmap (#565, before it My Brand Book's
   * overview, #544): the home a sign-in that asked for no page lands on while the brand book is on.
   */
  root: '/brand',
  /** The goal, role, career stage and consent. */
  start: '/brand/start',
  /** The four tests: each one's state, date, results and retake. */
  tests: '/brand/tests',
  /** The five tests of Phase 23 (#617), behind their own switch (`BRAND_TESTS_V2`): each one's level and progress. */
  testsV2: '/brand/tests/v2',
  /** A synthetic sample of the five tests' pages, saving nothing (#617): for the founder's visual review. */
  testsV2Sample: '/brand/tests/v2/sample',
  /** A synthetic sample of the five tests' results pages (#621), from made-up answers: for the founder's review. */
  testsV2SampleResults: '/brand/tests/v2/sample/results',
  /** The brand AI's follow-up questions, once the four tests are done (#542). */
  interview: '/brand/interview',
  /** The three analyses, each with every earlier one (#542). */
  analyses: '/brand/analyses',
  /** The brand book (#543): made section by section, then read with its table of contents. */
  book: '/brand/book',
  /** The brand book's block editor (#543). */
  bookEdit: '/brand/book/edit',
  /** Every version of the brand book (#543). */
  bookVersions: '/brand/book/versions',
  /** The brand book as A4 pages, to print or save as a PDF (#543). */
  bookPrint: '/brand/book/print',
  /** Other people's view: the person's links for raters, who answered, and revoking one (#619). */
  raters: '/brand/raters',
  /**
   * The brand coach's old page (#546): since Xomoni, the brand agent (#748), it opens the agent's window on the journey,
   * so a link or bookmark to it still leads somewhere.
   */
  coach: '/brand/coach',
  /** Your journey with Xomoni's window open (#748): where the coach's old page sends, and links to the agent go. */
  xomoni: '/brand?xomoni=open',
  /** My Calendar (#630): not built yet, so its page says what it will hold, and holds nothing. */
  calendar: '/brand/calendar',
  /** My Content (#630): not built yet, so its page says what it will hold, and holds nothing. */
  content: '/brand/content',
  /**
   * My Cloud (#696, #698): the person's Telegram Saved Messages, connected from their own browser behind two locks
   * (ADR-0069). Its files come with #699.
   */
  cloud: '/brand/cloud',
  /**
   * LinkedIn in *My Channels* (#676): its tools aren't built yet, so its page says they will live there, and holds
   * nothing. Under `/brand`, so the brand book's switch and session guard it as they guard every brand page.
   */
  linkedin: '/brand/channels/linkedin',
  /** Instagram in *My Channels* (#676): as LinkedIn, a page that says its tools will live there, and holds nothing. */
  instagram: '/brand/channels/instagram',
  /** The privacy policy's section on the brand book. */
  privacy: `/privacy#${BRAND_PRIVACY_SECTION_ID}`,
} as const;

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

/** Whether `path` (a pathname, without query) is one of the brand book's pages. */
export function isBrandPath(path: string): boolean {
  return path === BRAND_ROUTES.root || path.startsWith(`${BRAND_ROUTES.root}/`);
}
