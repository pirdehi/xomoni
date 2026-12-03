import type { Metadata } from 'next';
import { Suspense } from 'react';
import { bookVersionData } from '@/modules/brand/server/book-pages';
import { BookVersionView } from '@/modules/brand/ui/book-versions';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'A version of your brand book', robots: { index: false, follow: false } };

// A version's id is known only at request time, and the root layout reads the address outside any Suspense boundary,
// so this page may block rather than prerender a shell, as a test's page does.
export const instant = false;

/** The address's segment after `/brand/book/versions/`: a version's id. */
type Props = { params: Promise<{ version: string }> };

/**
 * `/brand/book/versions/<id>`: one version of the brand book, read-only, with *Restore* (#543), under My Brand Book's *Brand book* tab (#544). Another person's
 * version, or one that doesn't exist, shows the not-found page.
 */
export default function BrandBookVersionPage({ params }: Props) {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="book" within>
        <Suspense fallback={<BrandSkeleton label="Loading this version" />}>
          <Version version={params.then((p) => p.version)} />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Version({ version }: { version: Promise<string> }) {
  const page = await bookVersionData(await version);
  return page.ok ? (
    <BookVersionView book={page.data.book} version={page.data.version} current={page.data.current} />
  ) : (
    <BrandLoadError title="A version of your brand book" message={page.message} />
  );
}
