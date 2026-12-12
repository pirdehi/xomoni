import type { Metadata } from 'next';
import { resourcesMetadata } from '@/modules/landing/server/resources';
import { ResourcesPage } from '@/modules/landing/ui/resources-page';

/** The page's title and description. */
export const metadata: Metadata = resourcesMetadata();

/** `/resources`: the blog, the podcast and videos, each coming soon (#688, `modules/landing`). Static. */
export default function Resources() {
  return <ResourcesPage />;
}
