import type { Metadata } from 'next';
import { Suspense } from 'react';
import { brandGlanceData } from '@/modules/brand/server/glance';
import { roadmapPageData } from '@/modules/brand/server/pages';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { BrandGlanceCard } from '@/modules/brand/ui/glance';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { YourJourneyMap, hasJourneyMap } from '@/modules/brand/ui/journey';
import { BrandRoadmap } from '@/modules/brand/ui/roadmap';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your journey', robots: { index: false, follow: false } };

/**
 * `/journey`: Your journey, the home after sign-in while the brand book is on (#565; Your brand roadmap until #736), in
 * the dashboard's brand-first menus: the map, where the traveller stands at the next stop with its one button, moving
 * from where this browser last saw it (#736); then every step from the person's stored stage, their tests and analyses;
 * once the book is ready, the brand at a glance after the map (#566's card). Behind the `BRAND_BOOK` switch (the
 * proxy answers 404 while it is off) and a session (signed out, to sign in and back).
 */
export default function BrandRoadmapPage() {
  return (
    <>
      <SiteHeader app />
      {/* No tabs on a phone: the map comes first, as the founder approved it (#736). */}
      <MyBrandBookSection tab="roadmap" tabs={false}>
        <Suspense fallback={<BrandSkeleton label="Loading your journey" />}>
          <Roadmap />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Roadmap() {
  const [page, glance] = await Promise.all([roadmapPageData(), brandGlanceData()]);
  return page.ok ? (
    <BrandRoadmap
      roadmap={page.data.roadmap}
      incomplete={page.data.incomplete}
      glance={glance && <BrandGlanceCard glance={glance} />}
      journey={
        hasJourneyMap(page.data.roadmap) ? (
          <YourJourneyMap roadmap={page.data.roadmap} seen={page.data.seen} />
        ) : undefined
      }
    />
  ) : (
    <BrandLoadError title="Your journey" message={page.message} />
  );
}
