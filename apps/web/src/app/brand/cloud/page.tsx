import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireComingPage } from '@/modules/brand/server/menu';
import { BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { ComingPlace } from '@/modules/brand/ui/coming';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'My Cloud', robots: { index: false, follow: false } };

/**
 * `/brand/cloud`: My Cloud (#696), the person's files from their own cloud, in *My brand*'s menu and marked
 * *Coming*. Not built yet, so the page says what it will hold and holds nothing: no sample and no made-up data.
 * Behind the `BRAND_BOOK` switch (the proxy answers 404 while it is off) and a session (signed out, to sign in and
 * back); it needs no consent, as it reads nothing.
 */
export default function BrandCloudPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="cloud">
        <Suspense fallback={<BrandSkeleton label="Loading My Cloud" />}>
          <Coming />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Coming() {
  await requireComingPage('cloud');
  return <ComingPlace place="cloud" />;
}
