import 'server-only';
// The home page's server side (#548): the brand book's switch, read once from the server's environment with
// `brandBookOn` (never `brandBookActive`, which reads the request's cookies and would make the page dynamic), the five
// tests' (`BRAND_TESTS_V2`, #680: `on` means the brand book's tests are the five, so the page counts five; `sample` and
// off, the four), and the page's description for them. The page is prerendered at build time, so on Vercel a change
// to either shows on the home page with the next deployment.
import type { Metadata } from 'next';
import { brandBookOn } from '@/modules/brand/server/flag';
import { testsV2On } from '@/modules/brand/server/tests-v2-flag';
import { publicPage } from '@/shared/config/page-metadata';
import { homeDescription } from '../domain/home';

/** What the home page takes from the server: whether the brand book is on, and whether its tests are the five. */
export interface HomePageProps {
  brandBook: boolean;
  /** Whether the brand book's tests are the five (`BRAND_TESTS_V2=on`, #680), so the page says five, not four. */
  fiveTests: boolean;
}

/**
 * The home page's props, from the server's environment: the brand book only while `BRAND_BOOK` is exactly `on`, and
 * the five tests only while `BRAND_TESTS_V2` is (a visitor's own switch can't be known on a static page).
 */
export function homePageProps(env: Readonly<Record<string, string | undefined>> = process.env): HomePageProps {
  return { brandBook: brandBookOn(env), fiveTests: testsV2On(env) };
}

/**
 * The home page's own metadata: its canonical address and `og:url` (`https://xomoni.com`), its description, brand first
 * and true for the switch, and its own share card (`app/opengraph-image.tsx`, #513). Its title is the site's default
 * (`app/layout.tsx`); Open Graph and Twitter repeat the title and the description, as on every public page.
 */
export function homeMetadata({ brandBook, fiveTests }: HomePageProps): Metadata {
  return publicPage({ path: '/', description: homeDescription(brandBook, fiveTests), ownCard: true });
}
