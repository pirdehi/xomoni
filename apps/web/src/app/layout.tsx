import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { ExtensionSessionSync } from '@/modules/extension/ui/extension-session-sync';
import { billingPagesOn } from '@/shared/config/billing-pages';
import {
  AUTHOR,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_OPEN_GRAPH,
  SITE_ORIGIN,
  SITE_TITLE,
  TITLE_TEMPLATE,
} from '@/shared/config/page-metadata';
import { BillingPagesProvider } from '@/shared/ui/billing-pages';
import { SiteFluentProvider } from '@/shared/ui/fluent-provider';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

// Xomoni, Your Brand Management System (#548; #528 and a digital footprint manager, #313, before): a service for a
// person's brand on LinkedIn and X. The site's default description says what Xomoni is for, true whether or not the
// brand book is switched on; the home page has its own, for the switch (`modules/landing/server/home.ts`). Each public
// page names its own address, title, description and card with `publicPage` (#513); these are the defaults of the
// pages that don't, which name no address of their own. The share card is `opengraph-image.tsx`'s; Next.js copies the
// Open Graph title, description and card to `twitter:*`.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: { default: SITE_TITLE, template: TITLE_TEMPLATE },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [AUTHOR],
  openGraph: SITE_OPEN_GRAPH,
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f4f1' },
    { media: '(prefers-color-scheme: dark)', color: '#0d0d0d' },
  ],
};

/**
 * Root layout: fonts, theme color, Fluent UI with server-rendered styles (ADR-0019) and the page shell, and one sign-in
 * with the Xomoni extension in this browser on every page (#232, ADR-0025). The sync comes first, so it keeps an
 * `#ext=` fragment before a page clears it. The footer learns from here whether the pages for paid plans are shown
 * (`BILLING_PAGES`, #420). The `auth` slot holds the sign-in window over whatever page a visitor is on, when the client
 * router goes to one of the window's addresses: `/login`, `/signup`, `/forgot-password` or the code page (#605, #606,
 * #608, ADR-0059); otherwise it is empty. `data-scroll-behavior="smooth"` tells Next.js that the page scrolls smoothly
 * (`globals.css`), so a move to another page jumps to its top at once rather than gliding up (#617).
 */
export default function RootLayout({ children, auth }: LayoutProps<'/'>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <ExtensionSessionSync />
        <BillingPagesProvider on={billingPagesOn()}>
          <SiteFluentProvider>
            {children}
            {auth}
          </SiteFluentProvider>
        </BillingPagesProvider>
      </body>
    </html>
  );
}
