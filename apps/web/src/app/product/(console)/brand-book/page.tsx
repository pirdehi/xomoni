import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireBrandBookPage } from '@/modules/admin/server/pages';
import { BrandBook } from '@/modules/admin/ui/brand-book';
import { ConsoleSkeleton } from '@/modules/admin/ui/page-frame';

export const metadata: Metadata = { title: 'Brand book', robots: { index: false, follow: false } };

/**
 * `/product/brand-book`: Xomoni's own brand book (#599), the logo, colours, typefaces and rules decided so far; a 404
 * for everyone but a super-admin.
 */
export default function ConsoleBrandBookPage() {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <Book />
    </Suspense>
  );
}

async function Book() {
  await requireBrandBookPage();
  return <BrandBook />;
}
