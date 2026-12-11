import type { Metadata } from 'next';
import { Suspense } from 'react';
import { startPageData } from '@/modules/brand/server/pages';
import { testsV2On } from '@/modules/brand/server/tests-v2-flag';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { StartForm } from '@/modules/brand/ui/start-form';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Start your brand book', robots: { index: false, follow: false } };

/**
 * `/brand/start`: the goal, role and career stage, the age and the consent (#541). Behind the `BRAND_BOOK` switch (the
 * proxy answers 404 while it is off) and a session (signed out, to sign in and back). While the five tests are on
 * (`BRAND_TESTS_V2`, #617), its lead announces them.
 */
export default function BrandStartPage() {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading your brand book" />}>
          <Start />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Start() {
  const page = await startPageData();
  return page.ok ? (
    <StartForm profile={page.data.profile} started={page.data.started} fiveTests={testsV2On()} />
  ) : (
    <BrandLoadError title="Start your brand book" message={page.message} />
  );
}
