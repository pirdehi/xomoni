import { SITE_DESCRIPTION, publicPage } from '@/shared/config/page-metadata';
import { HomePage } from '@/modules/landing/ui/home-page';
import { SoftwareApplicationJsonLd } from '@/shared/ui/structured-data';

/** The home page's address and description, with its own share card (`opengraph-image.tsx`, #513). */
export const metadata = publicPage({ path: '/', description: SITE_DESCRIPTION, ownCard: true });

/** `/`: the landing page (`modules/landing`), with Xomoni's JSON-LD for search engines (#513). */
export default function Home() {
  return (
    <>
      <SoftwareApplicationJsonLd />
      <HomePage />
    </>
  );
}
