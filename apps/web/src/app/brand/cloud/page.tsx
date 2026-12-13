import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { myCloudPageState } from '@/modules/my-cloud/server/page-state';
import { MyCloudPlace } from '@/modules/my-cloud/ui/my-cloud';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'My Cloud', robots: { index: false, follow: false } };

/**
 * `/brand/cloud`: My Cloud (#696, #698, ADR-0067), the person's Telegram Saved Messages, connected from their own
 * browser behind two locks. The server tells the page how to reach Telegram and whether a locked session is kept;
 * everything else happens in the browser. Behind the `BRAND_BOOK` switch (the proxy answers 404 while it is off) and a
 * session (signed out, to sign in and back); it needs no brand consent, as it reads nothing of the brand book.
 */
export default function BrandCloudPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="cloud">
        <Suspense fallback={<BrandSkeleton label="Loading My Cloud" />}>
          <Cloud />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Cloud() {
  const state = await myCloudPageState();
  return state.ok ? (
    <MyCloudPlace connection={state.connection} userId={state.userId} saved={state.saved} />
  ) : (
    <BrandLoadError
      title="My Cloud"
      message="My Cloud couldn’t check whether your connection is saved. Reload to try again."
    />
  );
}
