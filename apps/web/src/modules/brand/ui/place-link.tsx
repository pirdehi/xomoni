'use client';
// A link to one of My brand's places in the menus (#698): Next.js's client-side link, or, for a place whose page must
// load as a new document (`BrandTab.reload`, My Cloud with its own Content-Security-Policy, ADR-0067 §10), a plain
// anchor, so the browser loads the page and applies its policy.
import Link from 'next/link';
import type { ComponentProps } from 'react';

/** The props of a place's link: the anchor's own, with `href` required, and whether it loads a new document. */
export type PlaceLinkProps = Omit<ComponentProps<'a'>, 'href'> & { href: string; reload?: boolean };

/**
 * A place's link: a plain `<a>` when `reload` (a full page load), marked `data-full-load` so the menus' tests can tell,
 * and Next.js's `Link` otherwise.
 */
export function PlaceLink({ href, reload = false, ...anchor }: PlaceLinkProps) {
  // A plain anchor on purpose: a client-side navigation would keep the policy of the page it came from.
  return reload ? <a href={href} data-full-load="" {...anchor} /> : <Link href={href} {...anchor} />;
}
