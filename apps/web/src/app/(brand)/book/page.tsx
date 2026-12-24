import type { Metadata } from 'next';
import { Suspense } from 'react';
import { bookPageData } from '@/modules/brand/server/book-pages';
import { BookHome } from '@/modules/brand/ui/book-home';
import { BookOutlineView } from '@/modules/brand/ui/book-outline';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { PremiumEdition } from '@/modules/brand/ui/premium-edition';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Your brand book', robots: { index: false, follow: false } };

/**
 * `/book`: the brand book (#543). Before the analyses, the book as an empty book (#760): the steps that fill it,
 * its sections each ready or waiting, and the Premium edition, locked. Then *Create my brand book*, its twenty sections
 * made one after another, going on where they stopped when the page opens again; once made, the book to read; both with
 * the Premium edition under them. *My brand*'s Brand Book (#544, #565): it always opens, whatever step the person is on.
 */
export default function BrandBookPage() {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="book" wide>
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
  if (!page.ok) return <BrandLoadError title="Your brand book" message={page.message} />;
  if (page.data.outline) return <BookOutlineView outline={page.data.outline} />;
  // The book itself keeps the brand pages' column, for its lines' length; only the outline takes the wide page.
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '32px', minWidth: 0, maxWidth: '800px' }}>
      <BookHome
        book={page.data.book}
        jobs={page.data.jobs}
        current={page.data.current}
        callsLeft={page.data.callsLeft}
      />
      <PremiumEdition />
    </div>
  );
}
