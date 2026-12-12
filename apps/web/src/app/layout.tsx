import { SKY_PAGE_BACKGROUND } from '@xomoni/fluent-theme/sky';
import type { Metadata, Viewport } from 'next';
import { brandBookOn } from '@/modules/brand/server/flag';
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
import { BrandBookSwitchProvider } from '@/shared/ui/brand-book-switch';
import { SiteFluentProvider } from '@/shared/ui/fluent-provider';
import { SKY_FONT_CLASSES } from '@/shared/ui/sky-fonts';
import { ThemeSession } from '@/shared/ui/theme-session';
import '@xomoni/sky-material/sky.css';
import './globals.css';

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

/**
 * The browser bar's colour: Sky material's light page (mist), as the site opens light whatever the system prefers
 * (#640); a signed-in person's Dark changes it in the page (`applyThemePreference`).
 */
export const viewport: Viewport = { themeColor: SKY_PAGE_BACKGROUND.light };

/**
 * Root layout: Sky material's fonts and tokens (`sky.css`, ADR-0064), theme color, Fluent UI with server-rendered styles (ADR-0019) and the page shell, and one sign-in
 * with the Xomoni extension in this browser on every page (#232, ADR-0025). The sync comes first, so it keeps an
 * `#ext=` fragment before a page clears it. The footer learns from here whether the pages for paid plans are shown
 * (`BILLING_PAGES`, #420), and the header's account menu whether the brand book is on for everyone (`BRAND_BOOK=on`, #687). The `auth` slot holds the sign-in window over whatever page a visitor is on, when the client
 * router goes to one of the window's addresses: `/login`, `/signup`, `/forgot-password` or the code page (#605, #606,
 * #608, ADR-0059); otherwise it is empty. `data-scroll-behavior="smooth"` tells Next.js that the page scrolls smoothly
 * (`globals.css`), so a move to another page jumps to its top at once rather than gliding up (#617). The site is light
 * for anyone not signed in (#640, ADR-0065): `ThemeSession` puts a script in the page's head that draws the page,
 * before the first paint, in the theme a signed-in person chose on their account page, and keeps the signed-in mark it
 * reads. The script changes `<html>`'s attributes before React hydrates, hence `suppressHydrationWarning` there.
 */
export default function RootLayout({ children, auth }: LayoutProps<'/'>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={SKY_FONT_CLASSES} suppressHydrationWarning>
      <body>
        <ExtensionSessionSync />
        <ThemeSession />
        <BillingPagesProvider on={billingPagesOn()}>
          <BrandBookSwitchProvider on={brandBookOn()}>
            <SiteFluentProvider>
              {children}
              {auth}
            </SiteFluentProvider>
          </BrandBookSwitchProvider>
        </BillingPagesProvider>
      </body>
    </html>
  );
}
