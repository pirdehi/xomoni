import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireAccount } from '@/modules/auth/server/session';
import { AccountMain, AccountSkeleton } from '@/modules/auth/ui/account-layout';
import { AccountSettings } from '@/modules/auth/ui/account-settings';
import { DeleteAccountSection } from '@/modules/auth/ui/delete-account';
import { BillingAccountCard } from '@/modules/billing/ui/billing-section';
import { hasBrandData } from '@/modules/brand/server/brand-data';
import { BrandDataCard } from '@/modules/brand/ui/brand-data-card';
import { billingPagesOn } from '@/shared/config/billing-pages';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = { title: 'Account' };

/**
 * `/account`: sign-in email, password, sign-out and account deletion, a way to billing while the pages for paid
 * plans are shown (#422), and *Your brand data* for someone who has any (#547).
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
  const brandData = await hasBrandData();
  return (
    <>
      <AccountSettings account={account} />
      {billingPagesOn() && <BillingAccountCard />}
      <BrandDataCard hasData={brandData} />
      <DeleteAccountSection />
    </>
  );
}
