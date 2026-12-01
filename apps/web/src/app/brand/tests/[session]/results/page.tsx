import type { Metadata } from 'next';
import { Suspense } from 'react';
import { resultPageData } from '@/modules/brand/server/pages';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { TestResults } from '@/modules/brand/ui/results';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your results', robots: { index: false, follow: false } };

// A session's id is known only at request time, and the root layout reads the address (`usePathname`) outside any
// Suspense boundary, so this page may block rather than prerender a shell, as the console's account page does: it is
// one person's own test, read on the server for every request.
export const instant = false;

/** The address's segment after `/brand/tests/`: a session's id. */
type Props = { params: Promise<{ session: string }> };

/**
 * `/brand/tests/<session>/results`: a finished test's result, with the change since the take before it (#541). Still in
 * progress, the test; a session that isn't the person's, the not-found page.
 */
export default function BrandResultsPage({ params }: Props) {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading your results" />}>
          <Results session={params.then((p) => p.session)} />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Results({ session }: { session: Promise<string> }) {
  const page = await resultPageData(await session);
  return page.ok ? (
    <TestResults session={page.data.session} previous={page.data.previous} />
  ) : (
    <BrandLoadError title="Your results" message={page.message} />
  );
}
