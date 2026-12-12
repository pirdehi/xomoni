import type { MetadataRoute } from 'next';
import { digestList } from '@/modules/algorithm/server/digests';
import { servicePaths } from '@/modules/landing/server/services';
import { billingPagesOn } from '@/shared/config/billing-pages';

/**
 * `sitemap.xml` for the public pages: the services and each service's page (#638), each published digest of X's ranking
 * code (#430), and the plans, the terms of sale and the refund policy only while they are shown (#420, #422).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const digests = digestList().map((digest) => `/algorithm/${digest.month}`);
  const billing = billingPagesOn() ? ['/pricing', '/terms-of-sale', '/refunds'] : [];
  return [
    '',
    ...servicePaths(),
    '/install',
    '/algorithm',
    ...digests,
    '/risks',
    '/privacy',
    '/terms',
    ...billing,
    '/login',
    '/signup',
  ].map((path) => ({ url: `https://xomoni.com${path}` }));
}
