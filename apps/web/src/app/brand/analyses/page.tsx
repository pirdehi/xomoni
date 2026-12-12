import type { Metadata } from 'next';
import { Suspense } from 'react';
import { analysesPageData } from '@/modules/brand/server/pages';
import { AnalysesOverview } from '@/modules/brand/ui/analyses';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand analyses', robots: { index: false, follow: false } };

/**
 * `/brand/analyses`, My Analyses: the archetype, personality and professional analyses, each with its date and every
 * earlier one; the missing ones are made as the page opens (#542). While the five tests are on, every test result too
 * (#635). Before a finished interview, the interview.
 */
export default function BrandAnalysesPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="analyses">
        <Suspense fallback={<BrandSkeleton label="Loading your analyses" />}>
          <Analyses />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Analyses() {
  const page = await analysesPageData();
  return page.ok ? (
    <AnalysesOverview
      cards={page.data.cards}
      interviewOutdated={page.data.interviewOutdated}
      results={page.data.results}
    />
  ) : (
    <BrandLoadError title="Your analyses" message={page.message} />
  );
}
