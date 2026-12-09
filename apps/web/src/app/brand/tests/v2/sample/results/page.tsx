import type { Metadata } from 'next';
import { Suspense } from 'react';
import { sampleResultsPageData } from '@/modules/brand/server/results-v2';
import { BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { SampleResultsView } from '@/modules/brand/ui/v2-results';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Sample brand test results', robots: { index: false, follow: false } };

/** The query: `test`, one of the five (personality by default), and `level`, basic (default) or advanced. */
type Props = { searchParams: Promise<{ test?: string | string[]; level?: string | string[] }> };

/** The first value of a query parameter. */
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * `/brand/tests/v2/sample/results` (#621): the five tests' results pages from made-up answers, norms and words,
 * reading and saving nothing, for the founder's review on a preview deployment. Shown where the sample of the tests
 * is (`BRAND_TESTS_V2` `sample` or `on`); the site's 404 otherwise.
 */
export default function BrandTestsV2SampleResultsPage({ searchParams }: Props) {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading the sample results" />}>
          <Sample searchParams={searchParams} />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Sample({ searchParams }: Props) {
  const { test, level } = await searchParams;
  const page = await sampleResultsPageData(first(test), first(level));
  return <SampleResultsView testKey={page.key} level={page.level} report={page.report} sources={page.sources} />;
}
