'use client';
// The header and footer of every page, in Sky material (#687, ADR-0064), as the founder approved them on 2026-12-12:
// the main menu (How it works, Services, Pricing, Resources) left with the logo, the account corner on the right, a
// paper drawer on a phone, and a footer of four columns. Plain React and one CSS Module (`site-chrome.module.css`),
// so nothing of Fluent's look has to be undone. On the home page, the header stands on the painting at the top with no
// bar at all, then on a paper bar (#571, #612 before, in glass).
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type MouseEvent, useId, useState, useSyncExternalStore } from 'react';
import { GITHUB_URL, INSTALL_URL, ISSUES_URL, RELEASES_URL, SECURITY_URL } from '@/shared/config/site';
import { useBillingPages } from './billing-pages';
import { ACCOUNT_PATHS, HeaderAccount } from './header-account';
import { HeaderMenu, MenuLink } from './header-menu';
import { PhoneMenu } from './phone-menu';
import css from './site-chrome.module.css';
import { MAIN_LINKS, SERVICE_MENU, currentSection, hourStyle } from './site-nav';
import { SkyIcon } from './sky-icon';

export { SERVICE_MENU } from './site-nav';

/** How far the page scrolls before the home page's header stands on its paper bar, in pixels (the board's 8). */
const SCROLLED_FROM = 8;

/**
 * The Xomoni logotype, linking home: the mark, which stands for the X, then the letters "omoni" (ADR-0054), in the
 * logotype's own ink. Both are pictures, so the link's name is the word itself, kept for screen readers. `className`
 * adds to its look, such as its colour on a painted page. `decorative` draws it without the link and hidden from
 * assistive technology, as at the top of the phone's menu, beside *Close*.
 */
export function Logo({ className, decorative = false }: { className?: string; decorative?: boolean } = {}) {
  const art = (
    <>
      <Image src="/logo.png" alt="" width={32} height={32} priority={!decorative} />
      <span className={css.logoLetters} aria-hidden="true" data-logo-letters="" />
    </>
  );
  if (decorative)
    return (
      <span className={`${css.logo} ${className ?? ''}`} aria-hidden="true">
        {art}
      </span>
    );
  return (
    <Link href="/" className={`${css.logo} ${className ?? ''}`}>
      {art}
      <span className={css.srOnly}>Xomoni</span>
    </Link>
  );
}

/**
 * The page's painted hero, for the header to stand on it (#571): the hero's way in. The header's *Create your account*
 * leads where it does when it is a way to sign up (`/signup…`, such as the brand book's sign-up with the switch on),
 * else to `/signup`: the header never offers a page's other action, such as installing the extension.
 */
export interface HeaderHero {
  action: { label: string; href: string };
}

/** Whether the page is scrolled past the header's 8 px; `false` on the server and while hydrating. */
function useScrolled(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('scroll', onChange, { passive: true });
      return () => window.removeEventListener('scroll', onChange);
    },
    () => window.scrollY > SCROLLED_FROM,
    () => false,
  );
}

/**
 * *Skip to the content*: focus goes to the page's main content, past the menu. With cached pages (`cacheComponents`),
 * an earlier page may still be in the document, hidden: the `<main>` shown is the one meant.
 */
function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
  const mains = Array.from(document.querySelectorAll('main'));
  const main = mains.find((element) => element.getClientRects().length > 0) ?? mains[0];
  if (!main) return;
  event.preventDefault();
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus();
}

/**
 * The site's sticky header, in Sky material (#687). Every page but a bare one gets the account corner
 * (`HeaderAccount`): *Sign in* and *Create your account* for visitors and for a sign-in that still owes its code
 * (#610), *Dashboard* and the account menu for signed-in people, never an account they already have. Public pages also
 * get the main menu: *How it works*, *Services* (a menu of the four services, `SERVICE_MENU`), *Pricing* and
 * *Resources*; the part of it the page is under carries the sun dot (`aria-current="page"`). Below 960 px those fold
 * into the phone's menu, a drawer (`PhoneMenu`). Pages of the signed-in app (`app`) show only the account corner.
 *
 * A page with a painted hero passes `hero` (#571): the hero starts under the header. At the top of the page there is
 * no bar at all, the words in night on the sky and *Create your account* the paper on-sky button (`data-look="clear"`);
 * from 8 px of scroll, and on every other page from the start, the header is a paper bar with a line under it, and
 * *Create your account* the night primary button with the half sun (`data-look="paper"`).
 *
 * Just before it, a marker of no height (`data-page-top`) stays in the page's flow, so a link followed from far down a
 * page opens the next page at its top: Next.js scrolls only when none of a page's first elements is in view, and a
 * sticky header always is (#617). Before that, *Skip to the content*, hidden until the first Tab.
 *
 * A page for someone with no account and nothing to sign in to, such as the form a rater opens from their link (#619),
 * passes `bare`: the logo alone, like a checkout page, with no menu or account corner, and no look up of a session.
 */
export function SiteHeader({ app = false, hero, bare = false }: { app?: boolean; hero?: HeaderHero; bare?: boolean }) {
  const scrolled = useScrolled();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const look = hero && !scrolled ? 'clear' : 'paper';
  const signUpHref = hero?.action.href.startsWith(ACCOUNT_PATHS.signUp) ? hero.action.href : ACCOUNT_PATHS.signUp;
  const current = currentSection(pathname);
  const mark = (section: typeof current) => (current === section ? ('page' as const) : undefined);
  return (
    <>
      <a href="#main" className={css.skip} onClick={skipToContent}>
        Skip to the content
      </a>
      {/* The page's top, for Next.js's scroll on a move between pages (#617). It scrolls a page back to its top only
          when none of the page's first elements is in view, and the sticky header always is, at the top: so a link
          followed from far down opened the next page part way down, under the header. This marker isn't sticky. */}
      <span className={css.top} aria-hidden data-page-top="" />
      <header
        className={css.header}
        data-print="hide"
        data-look={look}
        data-over-hero={hero ? '' : undefined}
        data-drawer-open={drawerOpen ? '' : undefined}
      >
        <div className={css.bar}>
          <Logo />
          {!bare && (
            <nav className={css.nav} aria-label="Main">
              {!app && (
                <ul className={css.links}>
                  <li>
                    {/* A plain link, as before #687: chosen again at /#how, the browser brings the section back. */}
                    <a href={MAIN_LINKS.how.href} className={css.link}>
                      {MAIN_LINKS.how.label}
                    </a>
                  </li>
                  <li>
                    <ServicesMenu current={current === 'services'} />
                  </li>
                  <li>
                    <Link href={MAIN_LINKS.pricing.href} className={css.link} aria-current={mark('pricing')}>
                      {MAIN_LINKS.pricing.label}
                    </Link>
                  </li>
                  <li>
                    <Link href={MAIN_LINKS.resources.href} className={css.link} aria-current={mark('resources')}>
                      {MAIN_LINKS.resources.label}
                    </Link>
                  </li>
                </ul>
              )}
              <span className={css.spacer} />
              <HeaderAccount look={look === 'clear' ? 'sky' : 'paper'} signUpHref={signUpHref} />
              {!app && (
                <span className={css.phoneOnly}>
                  <PhoneMenu signUpHref={signUpHref} logo={<Logo decorative />} onOpenChange={setDrawerOpen} />
                </span>
              )}
            </nav>
          )}
        </div>
      </header>
    </>
  );
}

/**
 * The *Services* menu (#638, #687): a button that opens the four services on a paper panel, each its hour's disc and
 * its name; the row under the pointer takes its hour's wash. On a service's page, *Services* carries the sun dot and
 * that service's row is marked too.
 */
function ServicesMenu({ current }: { current: boolean }) {
  const pathname = usePathname();
  return (
    <HeaderMenu
      label={SERVICE_MENU.label}
      buttonClassName={css.link}
      current={current}
      menuName={SERVICE_MENU.label}
      panelClassName={css.servicesPanel}
      buttonData={{ 'data-services-menu': '' }}
    >
      {SERVICE_MENU.items.map((item) => (
        <MenuLink
          key={item.href}
          href={item.href}
          className={css.row}
          current={pathname === item.href}
          style={hourStyle(item.hour)}
        >
          <span className={`${css.disc} sky-grain`} aria-hidden="true">
            <SkyIcon name={item.icon} size={18} />
          </span>
          {item.label}
        </MenuLink>
      ))}
    </HeaderMenu>
  );
}

/** One link of the footer: a site page through next/link; a home page section (How it works) or GitHub a plain link. */
function FooterLink({ href, label }: { href: string; label: string }) {
  return (
    <li>
      {href.startsWith('/') && !href.includes('#') ? (
        <Link href={href} className={css.footerLink}>
          {label}
        </Link>
      ) : (
        <a href={href} className={css.footerLink}>
          {label}
        </a>
      )}
    </li>
  );
}

/**
 * The site's footer in Sky material (#687): on mist under a line, the logotype and what Xomoni is, then four columns:
 * *Services*, *Xomoni* (the main menu's links), *Trust* (the policies, and the terms of sale and the refund policy only
 * while the server shows them, `BILLING_PAGES`, #420, #422) and *More* (the extension, what's new, the algorithm
 * digest, support and GitHub, which left the header). Every page a visitor may look for is here (#242). Below, the year
 * and that Xomoni is affiliated with neither X nor LinkedIn. No theme control: that is a signed-in person's, on their
 * account page (#640).
 */
export function SiteFooter() {
  const billing = useBillingPages();
  // Unique per footer: a page the visitor left may still be in the document, hidden (`cacheComponents`).
  const id = useId();
  const columns: [string, [string, string][]][] = [
    [SERVICE_MENU.label, SERVICE_MENU.items.map((item) => [item.href, item.label])],
    ['Xomoni', Object.values(MAIN_LINKS).map((link) => [link.href, link.label])],
    [
      'Trust',
      [
        ['/privacy', 'Privacy'],
        ['/terms', 'Terms'],
        ...(billing
          ? ([
              ['/terms-of-sale', 'Terms of sale'],
              ['/refunds', 'Refund policy'],
            ] as [string, string][])
          : []),
        ['/risks', 'Risks'],
        [SECURITY_URL, 'Security'],
      ],
    ],
    [
      'More',
      [
        [INSTALL_URL, 'Install the extension'],
        [RELEASES_URL, 'What’s new'],
        ['/algorithm', 'Algorithm digest'],
        [ISSUES_URL, 'Support'],
        [GITHUB_URL, 'GitHub'],
      ],
    ],
  ];
  return (
    <footer className={css.footer} data-print="hide">
      <div className={css.footerInner}>
        <div className={css.columns}>
          <div className={css.about}>
            <Logo />
            <p>Your Brand Management System. Know your brand, then show it.</p>
          </div>
          <nav className={css.footerNav} aria-label="Site">
            {columns.map(([title, links], i) => (
              <div key={title} className={css.column}>
                <p className={css.columnTitle} id={`${id}-${String(i)}`}>
                  {title}
                </p>
                <ul aria-labelledby={`${id}-${String(i)}`}>
                  {links.map(([href, label]) => (
                    <FooterLink key={href} href={href} label={label} />
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className={css.base}>
          <p>© 2026 Xomoni</p>
          <p>Not affiliated with X Corp. or LinkedIn Corporation.</p>
        </div>
      </div>
    </footer>
  );
}
