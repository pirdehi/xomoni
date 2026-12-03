import 'server-only';
// The home page's server side (#548): the brand book's switch, read once from the server's environment with
// `brandBookOn` (never `brandBookActive`, which reads the request's cookies and would make the page dynamic), and the
// page's description for it. The page is prerendered at build time, so on Vercel a change to `BRAND_BOOK` shows on the
// home page with the next deployment.
import type { Metadata } from 'next';
import { brandBookOn } from '@/modules/brand/server/flag';
import { homeDescription } from '../domain/home';

/** What the home page takes from the server: whether the brand book is on. */
export interface HomePageProps {
  brandBook: boolean;
}

/** The home page's props, from the server's environment: the brand book only while `BRAND_BOOK` is exactly `on`. */
export function homePageProps(env: Readonly<Record<string, string | undefined>> = process.env): HomePageProps {
  return { brandBook: brandBookOn(env) };
}

/**
 * The home page's own metadata: its description, brand first and true for the switch. Its title is the site's default
 * (`app/layout.tsx`), and Open Graph and Twitter take both from the page, as for every page.
 */
export function homeMetadata({ brandBook }: HomePageProps): Metadata {
  return { description: homeDescription(brandBook) };
}
