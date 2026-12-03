// xomoni.com's landing page (#548, #571): the site's header, the hero with the threshold scene, the sections below it,
// and the footer. A server component, so the hero's scene is static markup and never reaches the browser as code
// (`home-hero.tsx`); the sections are Fluent UI's, on the client (`home-sections.tsx`).
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';
import { heroActions } from './actions';
import { HomeHero } from './home-hero';
import { HomeSections } from './home-sections';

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
        <HomeSections brandBook={brandBook} />
      </main>
      <SiteFooter />
    </>
  );
}
