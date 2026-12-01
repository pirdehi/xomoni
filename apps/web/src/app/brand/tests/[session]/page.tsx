import type { Metadata } from 'next';
import { Suspense } from 'react';
import { testPageData } from '@/modules/brand/server/pages';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { TestRunner } from '@/modules/brand/ui/test-runner';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand test', robots: { index: false, follow: false } };

// A session's id is known only at request time, and the root layout reads the address (`usePathname`) outside any
// Suspense boundary, so this page may block rather than prerender a shell, as the console's account page does: it is
// one person's own test, read on the server for every request.
export const instant = false;

/** The address's segment after `/brand/tests/`: a session's id. */
type Props = { params: Promise<{ session: string }> };

/**
 * `/brand/tests/<session>`: one test in progress, picked up where it stopped (#541). Its id is read inside the Suspense
 * boundary, as Cache Components ask; a finished test goes to its result, and a session that isn't the person's shows the
 * not-found page.
 */
export default function BrandTestPage({ params }: Props) {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading your test" />}>
          <Test session={params.then((p) => p.session)} />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Test({ session }: { session: Promise<string> }) {
  const page = await testPageData(await session);
  return page.ok ? (
    <TestRunner session={page.data.session} />
  ) : (
    <BrandLoadError title="Your brand test" message={page.message} />
  );
}
