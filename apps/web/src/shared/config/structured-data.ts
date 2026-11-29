/**
 * Structured data about Xomoni for search engines (#513): one schema.org `SoftwareApplication`, as JSON-LD. It names
 * no social account (`sameAs`) until the maintainer confirms which are Xomoni's own.
 */
import { SITE_CARD, SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN } from './page-metadata';

/** Xomoni's author, with his public profile on GitHub, the owner of the repository (also the pages' `author`). */
export const AUTHOR = { name: 'Omid Pirdehi', url: 'https://github.com/pirdehi' } as const;

/**
 * Xomoni as a schema.org `SoftwareApplication`: the free browser extension for Chrome, Edge and Brave, with the home
 * page's share card as its picture. The price is the extension's, which is free; paid plans are not on sale.
 */
export const SOFTWARE_APPLICATION = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: SITE_NAME,
  url: SITE_ORIGIN,
  description: SITE_DESCRIPTION,
  applicationCategory: 'BrowserApplication',
  operatingSystem: 'Chrome, Edge, Brave',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  image: `${SITE_ORIGIN}${SITE_CARD.url}`,
  author: { '@type': 'Person', ...AUTHOR },
} as const;

/**
 * `data` as the text of a `<script type="application/ld+json">`: JSON with every `<` written `<`, so no value can
 * close the script element or open another one in the page.
 */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
