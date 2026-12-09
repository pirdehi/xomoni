import type { Metadata } from 'next';
import { Suspense } from 'react';
import { raterLinkPageData } from '@/modules/brand/server/raters';
import { BrandLoadError, BrandMain, BrandSkeleton } from '@/modules/brand/ui/brand-page';
import { RaterLinkPage } from '@/modules/brand/ui/rater-form';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

export const metadata: Metadata = {
  title: 'Share your view',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

// A link's token is known only at request time, and the root layout reads the address outside any Suspense boundary,
// so this page may block rather than prerender a shell, as a test's page does: it is one link, read for every request.
export const instant = false;

/** The address's segment after `/rate/`: a link's token. */
type Props = { params: Promise<{ token: string }> };

/**
 * `/rate/<token>`: where a rater's personal link leads (#619, ADR-0061), with no sign-in. The form while the link
 * waits, that it was answered or is closed otherwise; the site's 404 for a token that names no link, and while rater
 * links are off. Under the logo alone (`bare`): a rater has no account, so no sign-in, *Install* or site links. Never
 * indexed, never cached, and no `Referer` leaves it (`security-headers.ts`).
 */
export default function RaterPage({ params }: Props) {
  return (
    <>
      <SiteHeader bare />
      <BrandMain>
        <Suspense fallback={<BrandSkeleton label="Opening your link" />}>
          <Rater token={params.then((p) => p.token)} />
        </Suspense>
      </BrandMain>
      <SiteFooter />
    </>
  );
}

async function Rater({ token }: { token: Promise<string> }) {
  const value = await token;
  const page = await raterLinkPageData(value);
  return page.ok ? (
    <RaterLinkPage token={value} link={page.link} />
  ) : (
    <BrandLoadError title="Share your view" message={page.message} />
  );
}
