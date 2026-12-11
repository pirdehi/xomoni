import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSkyMaterialPage } from '@/modules/admin/server/pages';
import { Materials } from '@/modules/admin/ui/materials';
import { ConsoleSkeleton } from '@/modules/admin/ui/page-frame';

export const metadata: Metadata = { title: 'Sky material', robots: { index: false, follow: false } };

/**
 * `/product/sky-material`: Sky material, Xomoni's design system and design material in one place (#643), where the design system stands, its rules, what
 * the site is painted with today, the approved components and what is open; a 404 for everyone but a super-admin.
 */
export default function ConsoleSkyMaterialPage() {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <Page />
    </Suspense>
  );
}

async function Page() {
  await requireSkyMaterialPage();
  return <Materials />;
}
