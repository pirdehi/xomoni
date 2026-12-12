import type { Metadata } from 'next';
import { Suspense } from 'react';
import { currentPlan } from '@/modules/billing/server/plan';
import { pricingMetadata } from '@/modules/billing/server/pricing';
import { PricingPage } from '@/modules/billing/ui/pricing-page';
import { billingPagesOn } from '@/shared/config/billing-pages';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

/** The page's title and description. */
export const metadata: Metadata = pricingMetadata();

/**
 * `/pricing`: Xomoni's plans (#422, ADR-0042), public since #688, whatever `BILLING_PAGES` says: the header links to it.
 * The terms of sale and the refund policy are linked only while those pages are shown. The person's plan, and whether
 * sales are open, are read per request.
 */
export default function PricingRoute() {
  return (
    <>
      <SiteHeader />
      <Suspense>
        <Pricing />
      </Suspense>
      <SiteFooter />
    </>
  );
}

async function Pricing() {
  return <PricingPage plan={await currentPlan()} legal={billingPagesOn()} />;
}
