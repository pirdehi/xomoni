import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireComingPage } from '@/modules/brand/server/menu';
import { BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { ChannelSection } from '@/modules/brand/ui/brand-section';
import { ComingPlace } from '@/modules/brand/ui/coming';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Instagram', robots: { index: false, follow: false } };

/**
 * `/brand/channels/instagram`: Instagram in the dashboard's *My Channels* (#676), marked *Soon*. Its tools aren't built yet,
 * so the page says they will live here and holds nothing: no sample and no made-up data. Behind the `BRAND_BOOK`
 * switch (the proxy answers 404 while it is off) and a session (signed out, to sign in and back); it needs no consent,
 * as it reads nothing.
 */
export default function InstagramChannelPage() {
  return (
    <>
      <SiteHeader app />
      <ChannelSection channel="instagram">
        <Suspense fallback={<BrandSkeleton label="Loading Instagram" />}>
          <Coming />
        </Suspense>
      </ChannelSection>
      <SiteFooter />
    </>
  );
}

async function Coming() {
  await requireComingPage('instagram');
  return <ComingPlace place="instagram" />;
}
