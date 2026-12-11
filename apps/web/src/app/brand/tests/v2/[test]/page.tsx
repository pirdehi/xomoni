import type { Metadata } from 'next';
import { Suspense } from 'react';
import { testV2PageData } from '@/modules/brand/server/tests-v2';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { TestV2Page } from '@/modules/brand/ui/v2-test-page';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand test', robots: { index: false, follow: false } };

// The test's key is known only at request time, and the person's take is theirs alone: read for every request, as
// the four tests' page is.
export const instant = false;

/** The address's segment after `/brand/tests/v2/`: a test's key. */
type Props = { params: Promise<{ test: string }> };

/**
 * `/brand/tests/v2/<test>`: one of the five tests (#617), its intro before a take, then the person's take at its level,
 * picked up where it stopped, its done state with the next test, and its sources. A test that isn't there is the
 * not-found page.
 */
export default function BrandTestV2Page({ params }: Props) {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading your test" />}>
          <Test test={params.then((p) => p.test)} />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Test({ test }: { test: Promise<string> }) {
  const page = await testV2PageData(await test);
  if (!page.ok) return <BrandLoadError title="Your brand test" message={page.message} />;
  const { test: found, access, next, consents } = page.data;
  return found ? (
    <TestV2Page test={found.instrument} take={found.take} access={access} next={next} consents={consents} />
  ) : null;
}
