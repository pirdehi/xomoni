import type { Metadata } from 'next';
import { homeMetadata, homePageProps } from '@/modules/landing/server/home';
import { HomePage } from '@/modules/landing/ui/home-page';

/**
 * The home page's address and description, brand first and true for the brand book's switch, with its own share card
 * (`opengraph-image.tsx`, #513); the title is the site's default.
 */
export function generateMetadata(): Metadata {
  return homeMetadata(homePageProps());
}

/**
 * `/`: the landing page (`modules/landing`). The brand book's switch is read from the server's environment, never
 * from the request, so the page stays static (#548).
 */
export default function Home() {
  return <HomePage {...homePageProps()} />;
}
