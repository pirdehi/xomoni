import type { Metadata } from 'next';
import { Suspense } from 'react';
import { testsPageData } from '@/modules/brand/server/pages';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { TestsOverview } from '@/modules/brand/ui/tests-overview';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand tests', robots: { index: false, follow: false } };

/** `/brand/tests`: the four tests, each one's state, date, results and retake (#541). Before consent, the start page. */
export default function BrandTestsPage() {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading your tests" />}>
          <Tests />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Tests() {
  const page = await testsPageData();
  return page.ok ? (
    <TestsOverview cards={page.data.cards} allDone={page.data.allDone} />
  ) : (
    <BrandLoadError title="Your brand tests" message={page.message} />
  );
}
