/**
 * What each page of xomoni.com tells search engines and the apps a link is shared in (#513): its canonical address,
 * its Open Graph card and whether it may be indexed. Pure, so the rules are checked in unit tests without Next.js.
 *
 * Next.js merges a route's metadata shallowly: a page that sets `openGraph` replaces the root layout's whole
 * `openGraph`. So `publicPage` always returns a complete one (the site's name, type and locale with the page's own
 * address, title, description and card), and the root layout keeps no fixed address of its own.
 */
import type { Metadata } from 'next';

/** The site's public origin: the base of every canonical address and card (`metadataBase` in the root layout). */
export const SITE_ORIGIN = 'https://xomoni.com';

/** The name LinkedIn, Facebook and the rest show above a shared link's title (`og:site_name`). */
export const SITE_NAME = 'Xomoni';

/** The language of every page (`og:locale`); the pages are written in English only. */
export const SITE_LOCALE = 'en_US';

/** The home page's title, and every page's when it has none of its own (the root layout's `title.default`). */
export const SITE_TITLE = 'Xomoni — Your Brand Management System';

/**
 * The description of every page that has none of its own (the root layout's): what Xomoni is for, true whether or not
 * the brand book is switched on. The home page has its own, for the switch (`modules/landing`).
 */
export const SITE_DESCRIPTION =
  'Xomoni, your brand management system: your personal brand, designed with you and run on LinkedIn and X under your control. Open source.';

/** Xomoni's author, with his public profile on GitHub, the owner of the repository (the pages' `author`). */
export const AUTHOR = { name: 'Omid Pirdehi', url: 'https://github.com/pirdehi' } as const;

/** How the root layout's template turns a page's own title into its full one (`Install · Xomoni`). */
export const TITLE_TEMPLATE = `%s · ${SITE_NAME}`;

/**
 * A share card's size: 1200 × 630, the 1.91:1 LinkedIn, Facebook and X show whole, and large enough for every app's
 * crop. The cards themselves are drawn by `shared/ui/share-card.tsx`.
 */
export const SHARE_CARD_SIZE = { width: 1200, height: 630 } as const;

/** What a share card is: a PNG, which every app reads. */
export const SHARE_CARD_TYPE = 'image/png';

/** The alt text of the site's own card, the home page's, which pages without a card of their own show too. */
export const SITE_CARD_ALT =
  'Xomoni, Your Brand Management System. Who am I? What’s my purpose? What are my core values? What’s my legacy? Your brand book first. Free and open source.';

/**
 * The site's card, served by `app/opengraph-image.tsx`, for a public page without a card of its own. A page with its
 * own card names none: its `opengraph-image` file fills in the image, which Next.js does only when the page's
 * `openGraph` has no `images`.
 */
export const SITE_CARD = {
  url: '/opengraph-image',
  ...SHARE_CARD_SIZE,
  type: SHARE_CARD_TYPE,
  alt: SITE_CARD_ALT,
} as const;

/**
 * The Open Graph fields every page shares: the root layout's `openGraph`, which `publicPage` repeats in full because a
 * page's `openGraph` replaces the layout's.
 */
export const SITE_OPEN_GRAPH = { type: 'website', siteName: SITE_NAME, locale: SITE_LOCALE } as const;

/** What a public page says about itself to `publicPage`. */
export interface PublicPage {
  /** The page's path, `/` for the home page: its canonical address and `og:url`. Never a query or a fragment. */
  path: string;
  /** The page's own title, which the layout's template completes; none on the home page, which has the site's. */
  title?: string;
  /** What the page says, in a sentence or two: `description`, `og:description` and `twitter:description`. */
  description: string;
  /**
   * Whether the route has its own `opengraph-image`; if not, the page shares the site's card. `true` lets the route's
   * card file fill in the image with its own `alt`. A card file in a dynamic segment (`/services/<id>`) exports one
   * `alt` for every page it draws, so such a page passes its own card's text alternative instead (`{ alt }`) and names
   * the card itself, at `<path>/opengraph-image`.
   */
  ownCard?: boolean | { alt: string };
}

/** `path` as an absolute address on xomoni.com, with no trailing slash (`https://xomoni.com` for the home page). */
export function canonicalUrl(path: string): string {
  if (!path.startsWith('/') || /[?#]/.test(path) || path.startsWith('//'))
    throw new Error(`A page's path starts with one / and has no query or fragment: ${path}`);
  const trimmed = path.replace(/\/+$/, '');
  return `${SITE_ORIGIN}${trimmed}`;
}

/**
 * The card a page names itself (`ownCard: { alt }`): its route's `opengraph-image`, at the page's own path, 1200 × 630,
 * with the page's text alternative. Relative, like `SITE_CARD`, so the root layout's `metadataBase` makes it absolute.
 */
export function ownCardAt(path: string, alt: string) {
  canonicalUrl(path);
  const base = path.replace(/\/+$/, '');
  return { url: `${base}/opengraph-image`, ...SHARE_CARD_SIZE, type: SHARE_CARD_TYPE, alt } as const;
}

/** A page's full title, as the tab, `og:title` and `twitter:title` show it. */
export function fullTitle(title: string | undefined): string {
  return title === undefined ? SITE_TITLE : TITLE_TEMPLATE.replace('%s', title);
}

/**
 * The metadata of a public, indexable page: its title and description, its own canonical address and `og:url`, and a
 * complete `openGraph` with the site's name, type and locale and the page's card (the site's card unless `ownCard`;
 * the route's own card, named here, for `ownCard: { alt }`).
 * `twitter:card` comes from the root layout; Next.js copies the title, description and image to `twitter:*`.
 */
export function publicPage({ path, title, description, ownCard = false }: PublicPage): Metadata {
  const url = canonicalUrl(path);
  return {
    ...(title === undefined ? {} : { title }),
    description,
    alternates: { canonical: url },
    openGraph: {
      ...SITE_OPEN_GRAPH,
      url,
      title: fullTitle(title),
      description,
      ...(ownCard === true ? {} : { images: [ownCard === false ? SITE_CARD : ownCardAt(path, ownCard.alt)] }),
    },
  };
}

/** What a page that must stay out of search engines says: neither indexed nor followed. */
export const NOINDEX = { index: false, follow: false } as const;

/**
 * The metadata of a page that search engines must not list: signed-in areas and one-time links. It names no canonical
 * address and no `og:url`, so a link to it never claims to be another page, the home page least of all.
 */
export function privatePage(title: string): Metadata {
  return { title, robots: NOINDEX };
}
