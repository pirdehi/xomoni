// xomoni.com's landing page (#548, #571, #577, and the redesign of 2026-12-05): the site's header, the hero with the
// threshold scene, How it works in the hero's sky, the story below it through a day's sky (the four chapters, the
// values, privacy, the questions and the first step), and the footer. A server component: the hero's scene, the steps'
// sky and the story's pictures are static markup and never reach the browser as code (`home-hero.tsx`,
// `home-steps.tsx`, `home-story.tsx`); only the question cycle, the install button and the phone's dock run there.
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';
import { heroActions } from './actions';
import { HomeHero } from './home-hero';
import { HomeSteps } from './home-steps';
import { HomeStory } from './home-story';

/**
 * The landing page at `/`: everything between the site header and footer. `brandBook` is the `BRAND_BOOK` switch as
 * the server read it (`modules/landing/server/home.ts`), and `fiveTests` whether the brand book's tests are the five
 * (`BRAND_TESTS_V2=on`, #680), which only the words count. The header takes the hero's look over it, with the hero's
 * way in as its call to action.
 */
export function HomePage({ brandBook, fiveTests = false }: { brandBook: boolean; fiveTests?: boolean }) {
  return (
    <>
      <SiteHeader hero={{ action: heroActions(brandBook).primary }} />
      <main>
        <HomeHero brandBook={brandBook} fiveTests={fiveTests} />
        <HomeSteps brandBook={brandBook} />
        <HomeStory brandBook={brandBook} fiveTests={fiveTests} />
      </main>
      <SiteFooter />
    </>
  );
}
