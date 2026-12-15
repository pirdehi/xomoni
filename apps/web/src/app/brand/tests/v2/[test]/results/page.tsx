import type { Metadata } from 'next';
import { Suspense } from 'react';
import { resultsNarrative } from '@/modules/brand/server/report-narrative';
import { groupParam, resultsV2PageData } from '@/modules/brand/server/results-v2';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { NoResultsYet, ResultsV2View } from '@/modules/brand/ui/v2-results';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand test results', robots: { index: false, follow: false } };

// The test's key is known only at request time, and the person's results are theirs alone: read for every request.
export const instant = false;

/** The address's segment after `/brand/tests/v2/` (a test's key), and the comparison group (`?group=`). */
type Props = {
  params: Promise<{ test: string }>;
  searchParams: Promise<{ group?: string | string[] }>;
};

/**
 * `/brand/tests/v2/<test>/results` (#621): the person's latest finished level of one of the five tests, as its basic
 * or advanced report, compared with the norm group picked in the address, and its sources. Before a level is
 * finished, the way to the test. A key that isn't one of the five is the not-found page. Under *My brand*'s My
 * Analyses, where every result is (#630), in the dashboard's menus. Compared with everyone, the report comes with the
 * brand AI's words when kept ones still fit, else the page asks for them as it opens (#636).
 */
export default function BrandTestV2ResultsPage({ params, searchParams }: Props) {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="analyses" within>
        <Suspense fallback={<BrandSkeleton label="Loading your results" />}>
          <Results params={params} searchParams={searchParams} />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Results({ params, searchParams }: Props) {
  const [{ test }, { group }] = await Promise.all([params, searchParams]);
  const page = await resultsV2PageData(test, groupParam(group));
  if (!page.ok) return <BrandLoadError title="Your brand test results" message={page.message} />;
  const { report, sources, norms, title, key } = page.data;
  if (!report) return <NoResultsYet title={title} testKey={key} sources={sources} />;
  // The words are the report compared with everyone's: a group the test has changes its bands and percentiles.
  const words = await resultsNarrative(page.data, norms?.group?.key ?? null);
  return (
    <ResultsV2View
      // A new view for each comparison: the words' state belongs to the report compared with everyone.
      key={norms?.group?.key ?? 'everyone'}
      report={report}
      sources={sources}
      norms={norms}
      narrative={words.narrative}
      writeNarrative={words.write}
    />
  );
}
