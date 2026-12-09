// My brand's menu (#630, the founder's structure of 2026-12-07): the person's brand in the dashboard's menus, one
// place for each thing. First the two guides that are not things a person owns, the roadmap (home after sign-in) and
// the brand coach; then the *My brand* group in the founder's order: My Brand Book, My Tests, My Analyses, My Calendar
// and My Content. Calendar and Content are coming: each has a page that says what it will hold, and holds nothing.
// Where a place leads depends on the server's switches (`BRAND_TESTS_V2` for My Tests), so the menu never links to a
// page that answers 404 for them; a place whose page this build lacks (`BUILT_PAGES`) is never a link. Pure.
import { BUILT_PAGES, type LaterPage } from './journey';
import { BRAND_ROUTES } from './routes';

/**
 * A place of the person's brand: a link of the menus, and the place a brand page marks as current. Results pages sit
 * under My Analyses, other people's view (#619) under My Tests, and the brand book's editor, versions and print view
 * under My Brand Book.
 */
export type BrandTabId = 'roadmap' | 'coach' | 'book' | 'tests' | 'analyses' | 'calendar' | 'content';

/** Whether a place is open, or coming: it has a page that says what it will hold, with nothing in it yet. */
export type BrandPlaceStatus = 'open' | 'coming';

/** The places that are coming: My Calendar and My Content. */
export type ComingPlaceId = Extract<BrandTabId, 'calendar' | 'content'>;

/** One place: its words, its page (null while this build lacks it: shown, never a link) and whether it is open. */
export interface BrandTab {
  readonly id: BrandTabId;
  readonly label: string;
  readonly href: string | null;
  readonly status: BrandPlaceStatus;
}

/**
 * The server's switches that change where a place leads, read once per deployment on the server (`server/menu.ts`)
 * and handed to the menus.
 */
export interface BrandMenuSwitches {
  /** `BRAND_TESTS_V2` is exactly `on`: My Tests opens the five tests (#617) instead of the four. */
  readonly testsV2: boolean;
}

/**
 * The switches the menus assume when none were handed to them: every one off. Off is always safe, as every place it
 * leads to is there while the brand book is on.
 */
export const SWITCHES_OFF: BrandMenuSwitches = { testsV2: false };

/** The person's brand in the menus: the guides before the group, then the *My brand* group's places. */
export interface BrandMenu {
  /** Roadmap and Brand coach, before *My brand*. */
  readonly guides: readonly BrandTab[];
  /** My Brand Book, My Tests, My Analyses, My Calendar and My Content, in that order. */
  readonly places: readonly BrandTab[];
}

/** Whether a later page is in this build: its place links to it, or, without it, is shown and never a link. */
function builtOr(built: Readonly<Record<LaterPage, boolean>>, page: LaterPage, href: string): string | null {
  return built[page] ? href : null;
}

/**
 * The menu for `switches`, with `built` saying which later pages this build has. My Tests leads to the five tests
 * while `BRAND_TESTS_V2` is on and to the four otherwise (the five's pages answer 404 then, sample or not). My Calendar
 * and My Content lead to their pages, which say they are coming.
 */
export function brandMenu(
  switches: BrandMenuSwitches = SWITCHES_OFF,
  built: Readonly<Record<LaterPage, boolean>> = BUILT_PAGES,
): BrandMenu {
  return {
    guides: [
      { id: 'roadmap', label: 'Roadmap', href: BRAND_ROUTES.root, status: 'open' },
      { id: 'coach', label: 'Brand coach', href: builtOr(built, 'coach', BRAND_ROUTES.coach), status: 'open' },
    ],
    places: [
      { id: 'book', label: 'My Brand Book', href: builtOr(built, 'book', BRAND_ROUTES.book), status: 'open' },
      {
        id: 'tests',
        label: 'My Tests',
        href: switches.testsV2 ? BRAND_ROUTES.testsV2 : BRAND_ROUTES.tests,
        status: 'open',
      },
      {
        id: 'analyses',
        label: 'My Analyses',
        href: builtOr(built, 'analyses', BRAND_ROUTES.analyses),
        status: 'open',
      },
      { id: 'calendar', label: 'My Calendar', href: BRAND_ROUTES.calendar, status: 'coming' },
      { id: 'content', label: 'My Content', href: BRAND_ROUTES.content, status: 'coming' },
    ],
  };
}

/** Every place of the menu, guides first, in menu order. */
export function allPlaces(menu: BrandMenu): readonly BrandTab[] {
  return [...menu.guides, ...menu.places];
}
