import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireTestsV2Sample } from '@/modules/brand/server/tests-v2';
import { BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { TestsV2Sample } from '@/modules/brand/ui/v2-sample';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Sample brand tests', robots: { index: false, follow: false } };

/** The query: `view`, the overview (default) or the test. */
type Props = { searchParams: Promise<{ view?: string | string[] }> };

/**
 * `/brand/tests/v2/sample`: the five tests' pages with a synthetic sample (#617), saving nothing, for the founder's
 * review on a preview deployment. Shown while `BRAND_TESTS_V2` is `sample` or `on` (unset on a preview deployment, it
 * is `sample`), to a person the brand book is on for; the site's 404 otherwise.
 */
export default function BrandTestsV2SamplePage({ searchParams }: Props) {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading the sample" />}>
          <Sample searchParams={searchParams} />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Sample({ searchParams }: Props) {
  const [, { view }] = await Promise.all([requireTestsV2Sample(), searchParams]);
  return <TestsV2Sample view={view === 'test' ? 'test' : 'overview'} />;
}
