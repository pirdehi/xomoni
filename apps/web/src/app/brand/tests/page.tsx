import type { Metadata } from 'next';
import { Suspense } from 'react';
import { testsPageData } from '@/modules/brand/server/pages';
import { testsV2On } from '@/modules/brand/server/tests-v2-flag';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { TestsOverview } from '@/modules/brand/ui/tests-overview';
import { TestsV2Invitation } from '@/modules/brand/ui/v2-overview';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand tests', robots: { index: false, follow: false } };

/**
 * `/brand/tests`: the four tests, each one's state, date, results and retake (#541), under *My brand*'s My Discovery (#565,
 * #630), in the dashboard's menus (#544). Before consent, the start page. While the five tests are on, a link to them
 * (#617), and My Discovery leads to them, so this page is marked as one under it.
 */
export default function BrandTestsPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="tests" within={testsV2On()}>
        <Suspense fallback={<BrandSkeleton label="Loading your tests" />}>
          <Tests />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Tests() {
  const page = await testsPageData();
  return page.ok ? (
    <>
      {testsV2On() && <TestsV2Invitation />}
      <TestsOverview cards={page.data.cards} allDone={page.data.allDone} />
    </>
  ) : (
    <BrandLoadError title="Your brand tests" message={page.message} />
  );
}
