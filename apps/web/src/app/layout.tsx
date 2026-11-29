import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { ExtensionSessionSync } from '@/modules/extension/ui/extension-session-sync';
import { billingPagesOn } from '@/shared/config/billing-pages';
import {
  SITE_DESCRIPTION,
  SITE_LOCALE,
  SITE_NAME,
  SITE_ORIGIN,
  SITE_TITLE,
  TITLE_TEMPLATE,
} from '@/shared/config/page-metadata';
import { AUTHOR } from '@/shared/config/structured-data';
import { BillingPagesProvider } from '@/shared/ui/billing-pages';
import { SiteFluentProvider } from '@/shared/ui/fluent-provider';
import { SoftwareApplicationJsonLd } from '@/shared/ui/structured-data';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

// Xomoni, Your Brand Management System (#528; a digital footprint manager before, #313): X today, LinkedIn next. The
// description says only what works today. Each public page names its own address, title, description and card with
// `publicPage` (#513); these are the defaults of the pages that don't, which name no address of their own. The share
// card is `opengraph-image.tsx`'s; Next.js copies the Open Graph title, description and card to `twitter:*`.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: { default: SITE_TITLE, template: TITLE_TEMPLATE },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [AUTHOR],
  openGraph: { type: 'website', siteName: SITE_NAME, locale: SITE_LOCALE },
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
 * (`BILLING_PAGES`, #420). The `<head>` carries Xomoni's JSON-LD, here because only the root layout is never made again
 * in the browser (#513, `SoftwareApplicationJsonLd`).
 */
export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <head>
        <SoftwareApplicationJsonLd />
      </head>
      <body>
        <ExtensionSessionSync />
        <BillingPagesProvider on={billingPagesOn()}>
          <SiteFluentProvider>{children}</SiteFluentProvider>
        </BillingPagesProvider>
      </body>
    </html>
  );
}
