import type { Metadata } from 'next';
import { Suspense } from 'react';
import { bookEditorData } from '@/modules/brand/server/book-pages';
import { BookEditor } from '@/modules/brand/ui/book-editor';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Edit your brand book', robots: { index: false, follow: false } };

/**
 * `/brand/book/edit`: the brand book's block editor (#543). Saving keeps the changes as a new version. Before the book
 * is made, the book's page.
 */
export default function BrandBookEditPage() {
  return (
    <>
      <SiteHeader app />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Loading your brand book" />}>
          <Editor />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Editor() {
  const page = await bookEditorData();
  return page.ok ? (
    // Keyed by the version, so an editor left open never edits over a newer one.
    <BookEditor
      key={page.data.version.id}
      book={page.data.book}
      version={page.data.version}
      sections={page.data.sections}
    />
  ) : (
    <BrandLoadError title="Edit your brand book" message={page.message} />
  );
}
