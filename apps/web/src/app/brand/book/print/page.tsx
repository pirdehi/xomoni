import type { Metadata } from 'next';
import { Suspense } from 'react';
import { bookPrintData } from '@/modules/brand/server/book-pages';
import { BookPrint } from '@/modules/brand/ui/book-print';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';

export const metadata: Metadata = { title: 'Print your brand book', robots: { index: false, follow: false } };

/**
 * `/brand/book/print`: the brand book as A4 pages, with no site chrome, to print or save as a PDF from the browser's
 * own print dialog (#543). Before the book is made, the book's page.
 */
export default function BrandBookPrintPage() {
  return (
    <Suspense
      fallback={
        <BrandMain>
          <BrandSkeleton label="Loading your brand book" />
        </BrandMain>
      }
    >
      <Print />
    </Suspense>
  );
}

async function Print() {
  const page = await bookPrintData();
  return page.ok ? (
    <BookPrint book={page.data.book} version={page.data.version} />
  ) : (
    <BrandMain>
      <BrandLoadError title="Print your brand book" message={page.message} />
    </BrandMain>
  );
}
