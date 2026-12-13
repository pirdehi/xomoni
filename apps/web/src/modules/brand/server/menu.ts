import 'server-only';
// My brand's menu on the server (#630): the switches that change where its places lead, and the check for the pages of
// the places that are coming (My Calendar, My Content and My Cloud, #696, and the channels LinkedIn and Instagram, #676). The switches are read where the routes wrap the menus
// (`app/brand/layout.tsx`, `app/dashboard/screen.tsx`), outside any Suspense boundary: they are part of the page's
// static shell, so a change to `BRAND_TESTS_V2` reaches the menus with the next deployment, as Vercel applies a changed
// variable only to a new deployment anyway.
import { notFound } from 'next/navigation';
import type { BrandMenuSwitches, ComingPageId } from '../domain/menu';
import { BRAND_ROUTES } from '../domain/routes';
import { type BrandDeps, brandDeps } from './access';
import { testsV2On } from './tests-v2-flag';

type Env = Readonly<Record<string, string | undefined>>;

/** The menus' switches from the server's environment: the five tests only while `BRAND_TESTS_V2` is exactly `on`. */
export function brandMenuSwitches(env: Env = process.env): BrandMenuSwitches {
  return { testsV2: testsV2On(env) };
}

/**
 * The check for a coming place's page, as every brand page has: the site's 404 while the brand book is off for this
 * request; then a signed-out visitor goes to sign in and back, and a session that owes its authenticator code to the
 * code page. It reads nothing of the person, and needs no consent: the page holds nothing of theirs.
 */
export async function requireComingPage(place: ComingPageId, deps: BrandDeps = brandDeps): Promise<void> {
  if (!(await deps.active())) notFound();
  await deps.requireViewer(BRAND_ROUTES[place]);
}
