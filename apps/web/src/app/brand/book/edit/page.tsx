import type { Metadata } from 'next';
import { Suspense } from 'react';
import { bookEditorData } from '@/modules/brand/server/book-pages';
import { BookEditor } from '@/modules/brand/ui/book-editor';
import { BrandLoadError, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { MyBrandBookSection } from '@/modules/brand/ui/brand-section';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Edit your brand book', robots: { index: false, follow: false } };

/** The query: `section`, the section the editor opens on (#566); the editor checks it. */
type Props = { searchParams: Promise<{ section?: string | string[] }> };

/**
 * `/brand/book/edit`: the brand book's block editor (#543), under My Brand Book's *Brand book* tab (#544). Saving keeps the changes as a new version. Before the book
 * is made, the book's page. `?section=visual` opens on that section (#566).
 */
export default function BrandBookEditPage({ searchParams }: Props) {
  return (
    <>
      <SiteHeader app />
      <MyBrandBookSection tab="book" within>
        <Suspense fallback={<BrandSkeleton label="Loading your brand book" />}>
          <Editor searchParams={searchParams} />
        </Suspense>
      </MyBrandBookSection>
      <SiteFooter />
    </>
  );
}

async function Editor({ searchParams }: Props) {
  const [page, { section }] = await Promise.all([bookEditorData(), searchParams]);
  return page.ok ? (
    // Keyed by the version, so an editor left open never edits over a newer one.
    <BookEditor
      key={page.data.version.id}
      book={page.data.book}
      version={page.data.version}
      sections={page.data.sections}
      start={typeof section === 'string' ? section : undefined}
    />
  ) : (
    <BrandLoadError title="Edit your brand book" message={page.message} />
  );
}
