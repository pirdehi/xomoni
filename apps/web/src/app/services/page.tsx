import type { Metadata } from 'next';
import { servicesHubMetadata, servicesPageProps } from '@/modules/landing/server/services';
import { ServicesHubPage } from '@/modules/landing/ui/services-page';

/** The hub's title and description. */
export const metadata: Metadata = servicesHubMetadata();

/**
 * `/services`: Xomoni's three services as one journey (#638, `modules/landing`). The brand book's switch is read from
 * the server's environment, never from the request, so the page stays static.
 */
export default function Services() {
  return <ServicesHubPage {...servicesPageProps()} />;
}
