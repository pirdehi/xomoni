import type { Metadata } from 'next';
import { Suspense } from 'react';
import { interviewPageData } from '@/modules/brand/server/pages';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { InterviewFlow } from '@/modules/brand/ui/interview';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand interview', robots: { index: false, follow: false } };

/**
 * `/brand/interview`: the brand AI's follow-up questions once the tests are done (the five while they are on, #635, or
 * the four), one at a time, picked up where the person stopped (#542); *Finish later* leads to the tests, the five
 * while they are on (#680). Before consent, the start page; before the tests are done, the tests.
 */
export default function BrandInterviewPage() {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading your interview" />}>
          <Interview />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Interview() {
  const page = await interviewPageData();
  return page.ok ? (
    <InterviewFlow
      interview={page.data.interview}
      earlier={page.data.earlier}
      canRetake={page.data.canRetake}
      testsHref={page.data.testsHref}
    />
  ) : (
    <BrandLoadError title="Your interview" message={page.message} />
  );
}
