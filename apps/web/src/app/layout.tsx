import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { ExtensionSessionSync } from '@/modules/extension/ui/extension-session-sync';
import { billingPagesOn } from '@/shared/config/billing-pages';
import { THEME_SCRIPT } from '@/shared/config/theme';
import { BillingPagesProvider } from '@/shared/ui/billing-pages';
import { SiteFluentProvider } from '@/shared/ui/fluent-provider';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

// Xomoni, Your Brand Management System (#548; #528 and a digital footprint manager, #313, before): a service for a
// person's brand on LinkedIn and X. The site's default description says what Xomoni is for, true whether or not the
// brand book is switched on; the home page has its own, for the switch (`modules/landing/server/home.ts`). Open Graph
// and Twitter take each page's own title and description (Next.js fills them in when `openGraph` has none), so they
// are not repeated here.
export const metadata: Metadata = {
  metadataBase: new URL('https://xomoni.com'),
  title: {
    default: 'Xomoni — Your Brand Management System',
    template: '%s · Xomoni',
  },
  description:
    'Xomoni, your brand management system: your personal brand, designed with you and run on LinkedIn and X under your control. Open source.',
  applicationName: 'Xomoni',
  authors: [{ name: 'Omid Pirdehi', url: 'https://github.com/pirdehi' }],
  openGraph: {
    type: 'website',
    siteName: 'Xomoni',
    url: 'https://xomoni.com',
    images: [
      {
        url: '/screens/overview.png',
        width: 1440,
        height: 1000,
        alt: 'Xomoni’s dashboard for an X account: what is still on it, what Xomoni removed, and recent activity',
      },
    ],
  },
  twitter: { card: 'summary_large_image' },
};

/** The browser bar's colour: the light page's, as the site opens light (#640); a chosen dark theme changes it. */
export const viewport: Viewport = { themeColor: '#f4f4f1' };

/**
 * Root layout: fonts, theme color, Fluent UI with server-rendered styles (ADR-0019) and the page shell, and one sign-in
 * with the Xomoni extension in this browser on every page (#232, ADR-0025). The sync comes first, so it keeps an
 * `#ext=` fragment before a page clears it. The footer learns from here whether the pages for paid plans are shown
 * (`BILLING_PAGES`, #420). The `auth` slot holds the sign-in window over whatever page a visitor is on, when the client
 * router goes to one of the window's addresses: `/login`, `/signup`, `/forgot-password` or the code page (#605, #606,
 * #608, ADR-0059); otherwise it is empty. `data-scroll-behavior="smooth"` tells Next.js that the page scrolls smoothly
 * (`globals.css`), so a move to another page jumps to its top at once rather than gliding up (#617). The head's script
 * draws the page in the theme the person chose before the first paint, Light unless they chose otherwise (#640,
 * ADR-0064); it changes `<html>`'s attributes before React hydrates, hence `suppressHydrationWarning` there.
 */
export default function RootLayout({ children, auth }: LayoutProps<'/'>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/*
          The site's own constant code as the script's text, never raw HTML: React writes a script's string child as it
          is. Parser-inserted, so the CSP's 'unsafe-inline' allows it and Trusted Types don't apply (ADR-0014, ADR-0064).
        */}
        <script>{THEME_SCRIPT}</script>
      </head>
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
