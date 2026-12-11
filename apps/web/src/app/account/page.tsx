import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireAccount } from '@/modules/auth/server/session';
import { AccountMain, AccountSkeleton } from '@/modules/auth/ui/account-layout';
import { AccountSettings } from '@/modules/auth/ui/account-settings';
import { DeleteAccountSection } from '@/modules/auth/ui/delete-account';
import { BillingAccountCard } from '@/modules/billing/ui/billing-section';
import { hasBrandData } from '@/modules/brand/server/brand-data';
import { accountConsents } from '@/modules/brand/server/consents-v2';
import { BrandDataCard } from '@/modules/brand/ui/brand-data-card';
import { ConsentsCard } from '@/modules/brand/ui/consents-card';
import { billingPagesOn } from '@/shared/config/billing-pages';
import { privatePage } from '@/shared/config/page-metadata';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

/** Signed in only, so out of search engines and with no address of its own to share (#513). */
export const metadata: Metadata = privatePage('Account');

/**
 * `/account`: sign-in email, password, sign-out and account deletion, a way to billing while the pages for paid
 * plans are shown (#422), *Your brand data* for someone who has any (#547), and their consents to the five tests, each
 * withdrawable, for someone who gave one (#622).
 */
export default function AccountPage() {
  return (
    <>
      <SiteHeader app />
      <AccountMain>
        <Suspense fallback={<AccountSkeleton />}>
          <Account />
        </Suspense>
      </AccountMain>
      <SiteFooter />
    </>
  );
}

async function Account() {
  const account = await requireAccount('/account');
  const [brandData, consents] = await Promise.all([hasBrandData(), accountConsents()]);
  return (
    <>
      <AccountSettings account={account} />
      {billingPagesOn() && <BillingAccountCard />}
      <BrandDataCard hasData={brandData} />
      <ConsentsCard consents={consents} />
      <DeleteAccountSection />
    </>
  );
}
