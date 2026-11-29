// What Xomoni does today, as the home page tells it (#313, #528): the five things it does in every place it covers, and
// those places, each with where it stands. A person's footprint is the record their brand is built on, so these are the
// foundation of the brand system (`brand-system.ts`). A place Xomoni doesn't work in yet carries no feature and no date,
// so the page can't promise either. Pure: the words and the rules, no React.

/** The five things Xomoni does in every place it covers, in the order the home page tells them. */
export const PILLARS = ['discover', 'understand', 'clean', 'protect', 'shape'] as const;

/** One of the five things Xomoni does: discover, understand, clean up, protect or shape a footprint. */
export type Pillar = (typeof PILLARS)[number];

/** A pillar in words that hold for every place: its name and what it means. */
export interface PillarText {
  name: string;
  summary: string;
}

/** Each pillar's name and meaning. What it does in a given place is that place's `does`. */
export const PILLAR_TEXT: Readonly<Record<Pillar, PillarText>> = {
  discover: { name: 'Discover', summary: 'See what people find of you, and where.' },
  understand: { name: 'Understand', summary: 'What works for your brand, how it changes, and what stands out.' },
  clean: { name: 'Clean up', summary: 'Remove what no longer fits your brand, with a copy kept first.' },
  protect: { name: 'Protect', summary: 'Notice what is said and how your account is doing, before it hurts.' },
  shape: { name: 'Shape', summary: 'Build what you want to be known for, in your own voice.' },
};

/**
 * Where a place stands: Xomoni works there `today`, it is the one planned `next`, or it comes `later`. There are no
 * dates on purpose: nothing beyond X is scheduled.
 */
export type PlaceStatus = 'today' | 'next' | 'later';

/** The statuses in the order the page shows them. */
export const PLACE_STATUSES: readonly PlaceStatus[] = ['today', 'next', 'later'];

/** The badge each status shows. */
export const STATUS_LABEL: Readonly<Record<PlaceStatus, string>> = { today: 'Today', next: 'Next', later: 'Later' };

interface PlaceBase {
  /** A stable key for the page, never shown. */
  id: string;
  /** The place in plain words. No logo goes with it (the brand rule: platform names only in text). */
  name: string;
  summary: string;
}

/** A place Xomoni works in today, with what it does there for each pillar: only features that exist and ship. */
export interface AvailablePlace extends PlaceBase {
  status: 'today';
  does: Readonly<Record<Pillar, string>>;
}

/** A place that is planned. It can't name a feature (`does`), because none is built yet. */
export interface PlannedPlace extends PlaceBase {
  status: 'next' | 'later';
  does?: never;
}

/** A place where a person is present, is seen or wants to be seen, as far as Xomoni is concerned. */
export type Place = AvailablePlace | PlannedPlace;

/**
 * The places, in order: X today, LinkedIn next, then the rest (the product's order since 2026-11-29, #528). X's lines
 * name only what the extension and xomoni.com do today (the Library, the yearly counts and the insights from daily
 * numbers, Cleanup, Watch, Account health, Comments); change them with the product. LinkedIn's line says the only way
 * Xomoni will reach it: its official data export and its official API, never its pages.
 */
export const PLACES: readonly Place[] = [
  {
    id: 'x',
    name: 'X',
    status: 'today',
    summary: 'Your posts, replies, reposts and likes. In Chrome, Edge and Brave on a computer.',
    does: {
      discover: 'The Library: every post, reply, repost and like Xomoni knows, from X’s archive and your profile.',
      understand: 'Your posts year by year and, if you turn on daily numbers, your followers and engagement over time.',
      clean: 'Delete old posts, replies and reposts and undo likes, by date, with rules for what to keep.',
      protect: 'Watch follows the phrases and #hashtags you pick; Account health shows X’s warnings and Xomoni’s pace.',
      shape: 'Your replies and the replies you get, in one place. Xomoni never posts in your name.',
    },
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    status: 'next',
    summary:
      'Planned next, and not available yet: your record would come from LinkedIn’s official data export, and a post would go out only through its official API, after you approve it. Xomoni never runs on LinkedIn’s pages.',
  },
  {
    id: 'everywhere',
    name: 'Everywhere else your brand lives',
    status: 'later',
    summary:
      'Then Instagram, your email and what search shows for your name: one at a time, each only through an official route and on the same principles.',
  },
];

/** Whether Xomoni works in `place` today, so the page may say what it does there. */
export function isAvailable(place: Place): place is AvailablePlace {
  return place.status === 'today';
}

/** `places` by status, today first, then next, then later; places with the same status keep their order. */
export function inStatusOrder(places: readonly Place[]): Place[] {
  return PLACE_STATUSES.flatMap((status) => places.filter((place) => place.status === status));
}

/** What a pillar does today in one place: a line under the pillar on the home page. */
export interface PillarExample {
  place: string;
  text: string;
}

/**
 * What `pillar` does today, in each place Xomoni works in today, in order. A planned place adds nothing, so the page
 * never shows a feature that doesn't exist.
 */
export function examplesOf(pillar: Pillar, places: readonly Place[] = PLACES): PillarExample[] {
  return places.filter(isAvailable).map((place) => ({ place: place.name, text: place.does[pillar] }));
}
