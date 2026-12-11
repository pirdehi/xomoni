import type { Metadata } from 'next';
import { describe, expect, it } from 'vitest';
import {
  AUTHOR,
  NOINDEX,
  SHARE_CARD_SIZE,
  SITE_CARD,
  SITE_DESCRIPTION,
  SITE_LOCALE,
  SITE_NAME,
  SITE_OPEN_GRAPH,
  SITE_ORIGIN,
  SITE_TITLE,
  canonicalUrl,
  fullTitle,
  ownCardAt,
  privatePage,
  publicPage,
} from './page-metadata';

/** What the root layout sets that a page's metadata may replace: the parts this helper deals with. */
const LAYOUT: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  description: SITE_DESCRIPTION,
  openGraph: SITE_OPEN_GRAPH,
  twitter: { card: 'summary_large_image' },
};

/** Next.js's merge of a layout's metadata and a page's: shallow, so a page's `openGraph` replaces the layout's whole. */
const merged = (page: Metadata): Metadata => ({ ...LAYOUT, ...page });

/** An `openGraph` as a plain record, to read the fields every Open Graph variant may have. */
const og = (metadata: Metadata) => (metadata.openGraph ?? {}) as Record<string, unknown>;

describe('canonicalUrl (#513)', () => {
  it('makes a page’s path an address on xomoni.com, the home page with no trailing slash', () => {
    expect(canonicalUrl('/')).toBe('https://xomoni.com');
    expect(canonicalUrl('/install')).toBe('https://xomoni.com/install');
    expect(canonicalUrl('/algorithm/2026-11')).toBe('https://xomoni.com/algorithm/2026-11');
    expect(canonicalUrl('/install/')).toBe('https://xomoni.com/install');
  });

  it('refuses a path with a query, a fragment, no leading slash or another host', () => {
    for (const path of ['/install?utm_source=linkedin', '/install#how', 'install', '', '//evil.example/x'])
      expect(() => canonicalUrl(path), path).toThrow(/starts with one \//);
  });
});

describe('publicPage (#513)', () => {
  it('gives a page its own canonical address and og:url, both its path on xomoni.com', () => {
    for (const path of ['/install', '/risks', '/privacy', '/terms', '/login', '/algorithm/2026-11']) {
      const page = publicPage({ path, title: 'A page', description: 'What it says.' });
      expect(page.alternates?.canonical, path).toBe(`https://xomoni.com${path}`);
      expect(og(page).url, path).toBe(`https://xomoni.com${path}`);
    }
  });

  it('never names the home page as another page’s address', () => {
    const page = merged(publicPage({ path: '/privacy', title: 'Privacy Policy', description: 'What we keep.' }));
    expect(og(page).url).not.toBe(SITE_ORIGIN);
    expect(page.alternates?.canonical).not.toBe(SITE_ORIGIN);
  });

  it('keeps the layout’s site name, type and locale through Next.js’s shallow merge', () => {
    const page = merged(publicPage({ path: '/install', title: 'Install', description: 'Install it.' }));
    expect(og(page)).toMatchObject({ type: 'website', siteName: SITE_NAME, locale: SITE_LOCALE });
    for (const [key, value] of Object.entries(SITE_OPEN_GRAPH)) expect(og(page)[key], key).toBe(value);
    expect(SITE_LOCALE).toBe('en_US');
    // The layout's twitter card is untouched: a page never sets its own.
    expect(page.twitter).toEqual({ card: 'summary_large_image' });
  });

  it('shares the page’s own title and description, the title completed by the site’s template', () => {
    const page = publicPage({ path: '/risks', title: 'Risks', description: 'What to know first.' });
    expect(page.title).toBe('Risks');
    expect(page.description).toBe('What to know first.');
    expect(og(page)).toMatchObject({ title: 'Risks · Xomoni', description: 'What to know first.' });
  });

  it('gives the home page the site’s title, and no title of its own to template', () => {
    const page = publicPage({ path: '/', description: SITE_DESCRIPTION, ownCard: true });
    expect(page).not.toHaveProperty('title');
    expect(og(page).title).toBe(SITE_TITLE);
    expect(fullTitle(undefined)).toBe(SITE_TITLE);
    expect(fullTitle('Install')).toBe('Install · Xomoni');
  });

  it('shares the site’s 1200 × 630 card unless the route draws its own', () => {
    const shared = publicPage({ path: '/login', title: 'Sign in', description: 'Sign in.' });
    expect(og(shared).images).toEqual([SITE_CARD]);
    expect(SITE_CARD).toMatchObject({ url: '/opengraph-image', width: 1200, height: 630, type: 'image/png' });
    expect(SITE_CARD.alt.length).toBeGreaterThan(20);
    expect(SHARE_CARD_SIZE).toEqual({ width: 1200, height: 630 });

    // Next.js fills in a route's own card only when the page's openGraph has no `images` at all.
    const own = publicPage({ path: '/install', title: 'Install', description: 'Install it.', ownCard: true });
    expect(og(own)).not.toHaveProperty('images');
  });

  it('names a dynamic route’s own card at the page’s path, with the page’s own text alternative', () => {
    const page = publicPage({
      path: '/services/footprint',
      title: 'Footprint',
      description: 'Your past on X.',
      ownCard: { alt: 'Xomoni · Footprint: the card.' },
    });
    expect(og(page).images).toEqual([
      {
        url: '/services/footprint/opengraph-image',
        width: 1200,
        height: 630,
        type: 'image/png',
        alt: 'Xomoni · Footprint: the card.',
      },
    ]);
    expect(ownCardAt('/services/', 'A card.').url).toBe('/services/opengraph-image');
    expect(ownCardAt('/', 'A card.').url).toBe('/opengraph-image');
  });

  it('refuses to name a card at a path with a query, a fragment or another host', () => {
    for (const path of ['/services/footprint?x=1', '/services#a', '//evil.example/x', 'services'])
      expect(() => ownCardAt(path, 'A card.'), path).toThrow(/starts with one \//);
  });

  it('leaves a public page indexable', () => {
    expect(publicPage({ path: '/install', title: 'Install', description: 'Install it.' })).not.toHaveProperty('robots');
  });
});

describe('the site’s author (#513)', () => {
  it('is Omid Pirdehi, with his GitHub profile, the owner of the repository', () => {
    expect(AUTHOR).toEqual({ name: 'Omid Pirdehi', url: 'https://github.com/pirdehi' });
  });
});

describe('privatePage (#513)', () => {
  it('keeps a signed-in page out of search engines, neither indexed nor followed', () => {
    const page = privatePage('Dashboard');
    expect(page.title).toBe('Dashboard');
    expect(page.robots).toEqual({ index: false, follow: false });
    expect(NOINDEX).toEqual({ index: false, follow: false });
  });

  it('names no canonical address and no og:url, so a shared link never claims to be the home page', () => {
    const page = merged(privatePage('Account'));
    expect(page.alternates).toBeUndefined();
    expect(og(page).url).toBeUndefined();
    // What it inherits from the layout is the site's name, type and locale only.
    expect(og(page)).toEqual(SITE_OPEN_GRAPH);
  });
});
