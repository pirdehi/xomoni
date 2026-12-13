import type { Metadata } from 'next';
import { Suspense } from 'react';
import { testsV2PageData } from '@/modules/brand/server/tests-v2';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { TestsV2Home } from '@/modules/brand/ui/v2-consent';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your five brand tests', robots: { index: false, follow: false } };

/**
 * `/brand/tests/v2`: the five tests of Phase 23 (#617), each one's level and progress, while `BRAND_TESTS_V2` is `on`
 * (the site's 404 otherwise): then *My brand*'s My Discovery itself (#630). Before the brand book's consent, the start page;
 * before the five tests' own to the current words (#622), their consent form, which says so when older words were
 * agreed to.
 */
export default function BrandTestsV2Page() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="tests">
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
  if (!page.ok) return <BrandLoadError title="Your five brand tests" message={page.message} />;
  return <TestsV2Home consents={page.data.consents} cards={page.data.cards} />;
}
