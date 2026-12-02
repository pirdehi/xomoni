import type { Metadata } from 'next';
import { Suspense } from 'react';
import { analysisPageData } from '@/modules/brand/server/pages';
import { AnalysisView } from '@/modules/brand/ui/analysis-view';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand analysis', robots: { index: false, follow: false } };

// An analysis's id is known only at request time, and the root layout reads the address outside any Suspense
// boundary, so this page may block rather than prerender a shell, as a test's page does: it is one person's own
// analysis, read on the server for every request.
export const instant = false;

/** The address's segment after `/brand/analyses/`: an analysis's id. */
type Props = { params: Promise<{ analysis: string }> };

/**
 * `/brand/analyses/<id>`: one of the person's analyses, read-only (#542). Its id is read inside the Suspense boundary,
 * as Cache Components ask; an analysis that isn't the person's shows the not-found page.
 */
export default function BrandAnalysisPage({ params }: Props) {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="analyses" within>
        <Suspense fallback={<BrandSkeleton label="Loading your analysis" />}>
          <Analysis analysis={params.then((p) => p.analysis)} />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Analysis({ analysis }: { analysis: Promise<string> }) {
  const page = await analysisPageData(await analysis);
  return page.ok ? (
    <AnalysisView analysis={page.data.analysis} />
  ) : (
    <BrandLoadError title="Your analysis" message={page.message} />
  );
}
