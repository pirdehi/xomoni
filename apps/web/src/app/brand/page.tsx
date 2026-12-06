import type { Metadata } from 'next';
import { Suspense } from 'react';
import { brandGlanceData } from '@/modules/brand/server/glance';
import { roadmapPageData } from '@/modules/brand/server/pages';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { BrandGlanceCard } from '@/modules/brand/ui/glance';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { BrandRoadmap } from '@/modules/brand/ui/roadmap';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand roadmap', robots: { index: false, follow: false } };

/**
 * `/brand`: Your brand roadmap, the home after sign-in while the brand book is on (#565), in the dashboard's
 * brand-first menus: every step from the person's stored stage, their tests and analyses, and one button for the step
 * to do now; once the book is ready, the brand at a glance first (#566's card). Behind the `BRAND_BOOK` switch (the
 * proxy answers 404 while it is off) and a session (signed out, to sign in and back).
 */
export default function BrandRoadmapPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="roadmap">
        <Suspense fallback={<BrandSkeleton label="Loading your brand roadmap" />}>
          <Roadmap />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Roadmap() {
  const [page, glance] = await Promise.all([roadmapPageData(), brandGlanceData()]);
  return page.ok ? (
    <BrandRoadmap
      roadmap={page.data.roadmap}
      incomplete={page.data.incomplete}
      glance={glance && <BrandGlanceCard glance={glance} />}
    />
  ) : (
    <BrandLoadError title="Your brand roadmap" message={page.message} />
  );
}
