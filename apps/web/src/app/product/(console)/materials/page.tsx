import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireMaterialsPage } from '@/modules/admin/server/pages';
import { Materials } from '@/modules/admin/ui/materials';
import { ConsoleSkeleton } from '@/modules/admin/ui/page-frame';

export const metadata: Metadata = { title: 'Materials', robots: { index: false, follow: false } };

/**
 * `/product/materials`: Xomoni's design material in one place (#643), where the design system stands, its rules, what
 * the site is painted with today, the approved components and what is open; a 404 for everyone but a super-admin.
 */
export default function ConsoleMaterialsPage() {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <Page />
    </Suspense>
  );
}

async function Page() {
  await requireMaterialsPage();
  return <Materials />;
}
