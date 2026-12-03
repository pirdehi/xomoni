import type { Metadata } from 'next';
import { Suspense } from 'react';
import { bookVersionsData } from '@/modules/brand/server/book-pages';
import { BookVersions } from '@/modules/brand/ui/book-versions';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Versions of your brand book', robots: { index: false, follow: false } };

/** `/brand/book/versions`: every version of the brand book, newest first (#543), under My Brand Book's *Brand book* tab (#544). Before it is made, its page. */
export default function BrandBookVersionsPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="book" within>
        <Suspense fallback={<BrandSkeleton label="Loading your versions" />}>
          <Versions />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Versions() {
  const page = await bookVersionsData();
  return page.ok && page.data.book ? (
    <BookVersions book={page.data.book} versions={page.data.versions} />
  ) : (
    <BrandLoadError
      title="Versions of your brand book"
      message={page.ok ? 'Your brand book isn’t made yet.' : page.message}
    />
  );
}
