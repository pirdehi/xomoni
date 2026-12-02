import type { Metadata } from 'next';
import { Suspense } from 'react';
import { bookPageData } from '@/modules/brand/server/book-pages';
import { BookHome } from '@/modules/brand/ui/book-home';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand book', robots: { index: false, follow: false } };

/**
 * `/brand/book`: the brand book (#543). Before it is made, *Create my brand book*, then its twenty sections made one
 * after another, going on where they stopped when the page opens again; once made, the book to read. My Brand Book's
 * *Brand book* tab (#544). Before the analyses, the step the person is on.
 */
export default function BrandBookPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="book">
        <Suspense fallback={<BrandSkeleton label="Loading your brand book" />}>
          <Book />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Book() {
  const page = await bookPageData();
  return page.ok ? (
    <BookHome book={page.data.book} jobs={page.data.jobs} current={page.data.current} callsLeft={page.data.callsLeft} />
  ) : (
    <BrandLoadError title="Your brand book" message={page.message} />
  );
}
