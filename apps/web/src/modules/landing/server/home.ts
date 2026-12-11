import 'server-only';
// The home page's server side (#548): the brand book's switch, read once from the server's environment with
// `brandBookOn` (never `brandBookActive`, which reads the request's cookies and would make the page dynamic), and the
// page's description for it. The page is prerendered at build time, so on Vercel a change to `BRAND_BOOK` shows on the
// home page with the next deployment.
import type { Metadata } from 'next';
import { brandBookOn } from '@/modules/brand/server/flag';
import { publicPage } from '@/shared/config/page-metadata';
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
 * The home page's own metadata: its canonical address and `og:url` (`https://xomoni.com`), its description, brand first
 * and true for the switch, and its own share card (`app/opengraph-image.tsx`, #513). Its title is the site's default
 * (`app/layout.tsx`); Open Graph and Twitter repeat the title and the description, as on every public page.
 */
export function homeMetadata({ brandBook }: HomePageProps): Metadata {
  return publicPage({ path: '/', description: homeDescription(brandBook), ownCard: true });
}
