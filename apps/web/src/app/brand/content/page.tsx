import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireComingPage } from '@/modules/brand/server/menu';
import { BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { ComingPlace } from '@/modules/brand/ui/coming';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'My Content', robots: { index: false, follow: false } };

/**
 * `/brand/content`: My Content (#630), drafts and published posts, in *My brand*'s menu and marked
 * *Coming*. Not built yet, so the page says what it will hold and holds nothing: no sample and no made-up data.
 * Behind the `BRAND_BOOK` switch (the proxy answers 404 while it is off) and a session (signed out, to sign in and
 * back); it needs no consent, as it reads nothing.
 */
export default function BrandContentPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="content">
        <Suspense fallback={<BrandSkeleton label="Loading My Content" />}>
          <Coming />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Coming() {
  await requireComingPage('content');
  return <ComingPlace place="content" />;
}
