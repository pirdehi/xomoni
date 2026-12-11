import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireTechnicalDocPage } from '@/modules/admin/server/pages';
import { ConsoleSkeleton } from '@/modules/admin/ui/page-frame';
import { TechnicalDoc } from '@/modules/admin/ui/technical-doc';

export const metadata: Metadata = { title: 'Technical doc', robots: { index: false, follow: false } };

/**
 * `/product/technical-doc`: the project's technical documentation for developers (#646), the text of
 * `docs/TECHNICAL.md` drawn in the console; a 404 for everyone but a super-admin.
 */
export default function ConsoleTechnicalDocPage() {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <Page />
    </Suspense>
  );
}

async function Page() {
  const markdown = await requireTechnicalDocPage();
  return <TechnicalDoc markdown={markdown} />;
}
