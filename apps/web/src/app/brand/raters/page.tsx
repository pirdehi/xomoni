import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ratersPageData } from '@/modules/brand/server/raters';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { RatersPage } from '@/modules/brand/ui/raters';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Other people’s view', robots: { index: false, follow: false } };

/**
 * `/brand/raters`: other people's view (#619, ADR-0061), a page under *My brand*'s My Discovery (#630): the person's links
 * for raters, who answered (how many, never what), and revoking one. Before consent, the start page.
 */
export default function BrandRatersPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="tests" within>
        <Suspense fallback={<BrandSkeleton label="Loading your links" />}>
          <Raters />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Raters() {
  const page = await ratersPageData();
  return page.ok ? (
    <RatersPage overview={page.data.overview} now={page.data.now} />
  ) : (
    <BrandLoadError title="Other people’s view" message={page.message} />
  );
}
