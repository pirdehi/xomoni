import type { Metadata } from 'next';
import { Suspense } from 'react';
import { brandGlanceData } from '@/modules/brand/server/glance';
import { overviewPageData } from '@/modules/brand/server/pages';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { BrandGlanceCard } from '@/modules/brand/ui/glance';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { BrandOverview } from '@/modules/brand/ui/overview';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'My Brand Book', robots: { index: false, follow: false } };

/**
 * `/brand`: My Brand Book's overview, in the dashboard's menus (#544): the journey from the person's stored stage, the
 * next step and the tabs, and once the book is ready, the brand at a glance (#566). Behind the `BRAND_BOOK` switch (the
 * proxy answers 404 while it is off) and a session (signed out, to sign in and back).
 */
export default function MyBrandBookPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="overview">
        <Suspense fallback={<BrandSkeleton label="Loading My Brand Book" />}>
          <Overview />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Overview() {
  const [page, glance] = await Promise.all([overviewPageData(), brandGlanceData()]);
  return page.ok ? (
    <BrandOverview journey={page.data.journey} glance={glance && <BrandGlanceCard glance={glance} />} />
  ) : (
    <BrandLoadError title="My Brand Book" message={page.message} />
  );
}
