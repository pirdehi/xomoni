import type { Metadata } from 'next';
import { Suspense } from 'react';
import { coachPageData } from '@/modules/brand/server/pages';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { CoachChat } from '@/modules/brand/ui/coach';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand coach', robots: { index: false, follow: false } };

/**
 * `/brand/coach`: ask Xomoni's brand AI about your own brand, and only that (#546). The conversation is kept; each
 * question costs two of the day's brand AI calls. Before consent, the start page.
 */
export default function BrandCoachPage() {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading your brand coach" />}>
          <Coach />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Coach() {
  const page = await coachPageData();
  return page.ok ? (
    <CoachChat entries={page.data.entries} questionsLeft={page.data.questionsLeft} nextStep={page.data.nextStep} />
  ) : (
    <BrandLoadError title="Your brand coach" message={page.message} />
  );
}
