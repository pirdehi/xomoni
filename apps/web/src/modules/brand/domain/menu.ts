// My brand's menu (#630, the founder's structure of 2026-12-07): the person's brand in the dashboard's menus, one
// place for each thing. First the guide that is no thing a person owns, the journey (home after sign-in; the brand
// coach left it for Xomoni's round button, #748); then the *My brand* group in the founder's order: Brand Book, Discovery, Analysis, Calendar,
// Content and Cloud (#696). Calendar and Content are coming: each has a page that says what it will hold, and
// holds nothing. Cloud is open since #698: it connects the person's Telegram Saved Messages (ADR-0069).
// Where a place leads depends on the server's switches (`BRAND_TESTS_V2` for Discovery), so the menu never links to a
// page that answers 404 for them; a place whose page this build lacks (`BUILT_PAGES`) is never a link. Since #676 it
// also names the channels that are coming in the dashboard's *My Channels* group, LinkedIn and Instagram, each with a
// page (`/channels/…`) that says its tools will live there; X's places and the report are the dashboard's. Pure.
import { BUILT_PAGES, type LaterPage } from './journey';
import { BRAND_ROUTES } from './routes';

/**
 * A place of the person's brand: a link of the menus, and the place a brand page marks as current. Results pages sit
 * under Analysis, other people's view (#619) under Discovery, and the brand book's editor, versions and print view
 * under Brand Book.
 */
export type BrandTabId = 'roadmap' | 'coach' | 'book' | 'tests' | 'analyses' | 'calendar' | 'content' | 'cloud';

/** Whether a place is open, or coming: it has a page that says what it will hold, with nothing in it yet. */
export type BrandPlaceStatus = 'open' | 'coming';

/** The places that are coming: Calendar and Content. Cloud opened with #698. */
export type ComingPlaceId = Extract<BrandTabId, 'calendar' | 'content'>;

/** The channels of *My Channels* whose tools aren't built yet (#676): each has a page that says they will live there. */
export type ComingChannelId = 'linkedin' | 'instagram';

/** A page that says what is coming and holds nothing: Calendar's, Content's, or a channel's (#676). */
export type ComingPageId = ComingPlaceId | ComingChannelId;

/** A channel that is coming, in the dashboard's *My Channels* group: its name and its page, which says so. */
export interface ComingChannel {
  readonly id: ComingChannelId;
  readonly label: string;
  readonly href: string;
}

/** One place: its words, its page (null while this build lacks it: shown, never a link) and whether it is open. */
export interface BrandTab {
  readonly id: BrandTabId;
  readonly label: string;
  readonly href: string | null;
  readonly status: BrandPlaceStatus;
  /**
   * True when every link to the place must load its page as a new document, never by a client-side navigation: Cloud
   * (#698), whose page has a Content-Security-Policy of its own (ADR-0069 §10). A policy belongs to the document
   * first loaded, so a client-side move into the page would keep the previous page's and block Telegram.
   */
  readonly reload?: true;
}

/**
 * The server's switches that change where a place leads, read once per deployment on the server (`server/menu.ts`)
 * and handed to the menus.
 */
export interface BrandMenuSwitches {
  /** `BRAND_TESTS_V2` is exactly `on`: Discovery opens the five tests (#617) instead of the four. */
  readonly testsV2: boolean;
}

/**
 * The switches the menus assume when none were handed to them: every one off. Off is always safe, as every place it
 * leads to is there while the brand book is on.
 */
export const SWITCHES_OFF: BrandMenuSwitches = { testsV2: false };

/** The person's brand in the menus: the guides before the group, then the *My brand* group's places. */
export interface BrandMenu {
  /** Journey, before *My brand* (the brand coach left the menu for Xomoni's round button, #748). */
  readonly guides: readonly BrandTab[];
  /** Brand Book, Discovery, Analysis, Calendar, Content and Cloud, in that order. */
  readonly places: readonly BrandTab[];
  /** LinkedIn, then Instagram: the channels coming, last in *My Channels* after X (#676). */
  readonly channels: readonly ComingChannel[];
}

/** The channels coming, in the order *My Channels* lists them after X (#676). No date: they open when they are built. */
export const COMING_CHANNELS: readonly ComingChannel[] = [
  { id: 'linkedin', label: 'LinkedIn', href: BRAND_ROUTES.linkedin },
  { id: 'instagram', label: 'Instagram', href: BRAND_ROUTES.instagram },
];

/** Whether a later page is in this build: its place links to it, or, without it, is shown and never a link. */
function builtOr(built: Readonly<Record<LaterPage, boolean>>, page: LaterPage, href: string): string | null {
  return built[page] ? href : null;
}

/**
 * The menu for `switches`, with `built` saying which later pages this build has. Discovery leads to the five tests
 * while `BRAND_TESTS_V2` is on and to the four otherwise (the five's pages answer 404 then, sample or not). Calendar
 * and Content lead to their pages, which say they are coming, as LinkedIn and Instagram, the channels coming, do.
 * Cloud leads to its own page (#698).
 */
export function brandMenu(
  switches: BrandMenuSwitches = SWITCHES_OFF,
  built: Readonly<Record<LaterPage, boolean>> = BUILT_PAGES,
): BrandMenu {
  return {
    guides: [{ id: 'roadmap', label: 'Journey', href: BRAND_ROUTES.journey, status: 'open' }],
    places: [
      { id: 'book', label: 'Brand Book', href: builtOr(built, 'book', BRAND_ROUTES.book), status: 'open' },
      {
        id: 'tests',
        label: 'Discovery',
        href: switches.testsV2 ? BRAND_ROUTES.testsV2 : BRAND_ROUTES.tests,
        status: 'open',
      },
      {
        id: 'analyses',
        label: 'Analysis',
        href: builtOr(built, 'analyses', BRAND_ROUTES.analyses),
        status: 'open',
      },
      { id: 'calendar', label: 'Calendar', href: BRAND_ROUTES.calendar, status: 'coming' },
      { id: 'content', label: 'Content', href: BRAND_ROUTES.content, status: 'coming' },
      { id: 'cloud', label: 'Cloud', href: BRAND_ROUTES.cloud, status: 'open', reload: true },
    ],
    channels: COMING_CHANNELS,
  };
}
