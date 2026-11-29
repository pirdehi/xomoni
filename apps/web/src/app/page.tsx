import { SITE_DESCRIPTION, publicPage } from '@/shared/config/page-metadata';
import { HomePage } from '@/modules/landing/ui/home-page';

/** The home page's address and description, with its own share card (`opengraph-image.tsx`, #513). */
export const metadata = publicPage({ path: '/', description: SITE_DESCRIPTION, ownCard: true });

/** `/`: the landing page (`modules/landing`). */
export default function Home() {
  return <HomePage />;
}
