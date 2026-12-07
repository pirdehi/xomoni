import type { Metadata } from 'next';
import { Suspense } from 'react';
import { testsV2PageData } from '@/modules/brand/server/tests-v2';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { TestsV2Overview } from '@/modules/brand/ui/v2-overview';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your five brand tests', robots: { index: false, follow: false } };

/**
 * `/brand/tests/v2`: the five tests of Phase 23 (#617), each one's level and progress, under *My brand*'s Tests, while
 * `BRAND_TESTS_V2` is `on` (the site's 404 otherwise). Before consent, the start page.
 */
export default function BrandTestsV2Page() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="tests" within>
        <Suspense fallback={<BrandSkeleton label="Loading your tests" />}>
          <Tests />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Tests() {
  const page = await testsV2PageData();
  return page.ok ? (
    <TestsV2Overview cards={page.data.cards} access={page.data.access} />
  ) : (
    <BrandLoadError title="Your five brand tests" message={page.message} />
  );
}
