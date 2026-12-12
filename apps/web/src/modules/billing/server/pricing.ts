import 'server-only';
// `/pricing`'s server side (#688): its metadata, a public, indexable page with the site's own share card, whatever
// `BILLING_PAGES` says. The plan and whether sales are open are read per request by `plan.ts`.
import type { Metadata } from 'next';
import { publicPage } from '@/shared/config/page-metadata';
import { PRICING_PAGE } from '../domain/pricing';

/** `/pricing`'s metadata: its title and description, its canonical address and `og:url`, and the site's card. */
export function pricingMetadata(): Metadata {
  return publicPage({ path: '/pricing', title: PRICING_PAGE.title, description: PRICING_PAGE.description });
}
