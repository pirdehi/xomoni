// xomoni.com's landing page (#548, #571, #577): the site's header, the hero with the threshold scene, How it works in
// the hero's sky, the sections below it, and the footer. A server component, so the hero's scene and the steps' sky are
// static markup and never reach the browser as code (`home-hero.tsx`, `home-steps.tsx`); the sections after them are
// Fluent UI's, on the client (`home-sections.tsx`).
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';
import { heroActions } from './actions';
import { HomeHero } from './home-hero';
import { HomeSections } from './home-sections';
import { HomeSteps } from './home-steps';

/**
 * The landing page at `/`: everything between the site header and footer. `brandBook` is the `BRAND_BOOK` switch as
 * the server read it (`modules/landing/server/home.ts`). The header takes the hero's look over it, with the hero's way
 * in as its call to action.
 */
export function HomePage({ brandBook }: { brandBook: boolean }) {
  return (
    <>
      <SiteHeader hero={{ action: heroActions(brandBook).primary }} />
      <main>
        <HomeHero brandBook={brandBook} />
        <HomeSteps brandBook={brandBook} />
        <HomeSections brandBook={brandBook} />
      </main>
      <SiteFooter />
    </>
  );
}
