'use client';
// The header and footer of every page, on Fluent UI tokens (ADR-0019). On a phone, the header's links fold into one
// menu (#242). On the home page, the header takes the hero's look while it is over it (#571, ADR-0053).
import {
  Button,
  Menu,
  MenuItemLink,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import { Navigation24Regular } from '@fluentui/react-icons';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { GITHUB_URL, INSTALL_URL, ISSUES_URL, RELEASES_URL, SECURITY_URL } from '@/shared/config/site';
import { useBillingPages } from './billing-pages';
import { HeaderAccount } from './header-account';
import { ButtonLink } from './links';

/**
 * From this width the header's links fit beside the logo; below it they fold into the phone's menu (#242). 960 px since
 * the home page's redesign (#577) gave the header five section links: at 768 px they covered the logo.
 */
const WIDE_SCREEN = '(min-width: 960px)';

/** From this width the home page's header also holds the hero's call to action (#571). */
const LARGE_SCREEN = '(min-width: 1024px)';

/** The header bar's height: pages scroll their sections to just below it. */
const BAR_HEIGHT = 64;

/**
 * The hero's colours, which the home page's header takes while it is over the hero (#571): the painting's own, the
 * same in light and dark, as the sky is (ADR-0053). The orange is the hero's call to action's, deepened from the
 * concept's #e8622c so its cream words read at 4.6:1; the glass is light enough for the ink to read on the sky.
 */
const HERO_LOOK = {
  ink: '#10302a',
  glass: 'rgba(255, 255, 255, 0.34)',
  glassHover: 'rgba(255, 255, 255, 0.55)',
  glassLine: 'rgba(255, 255, 255, 0.55)',
  bar: 'rgba(226, 236, 252, 0.62)',
  cta: '#c24a1c',
  ctaHover: '#a83e15',
  ctaText: '#fff8ee',
} as const;

/** The hero's horizontal gutter, so the header's logo lines up with the hero's words (#571). */
const HERO_GUTTER = 'clamp(16px, 5.6vw, 80px)';

const useStyles = makeStyles({
  logo: {
    display: 'inline-flex',
    alignItems: 'flex-end',
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground1,
    textDecorationLine: 'none',
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  // The letters "omoni" after the mark, as the logotype sets them (ADR-0054): `public/omoni.svg` used as a mask, so
  // they take the text's color in both themes and over the hero. The mark fills 92 % of its 32 px image's height and
  // the letters are 0.724 of that tall and 3.73 times as wide; the margins close the image's empty sides and line the
  // letters up with the figure's feet.
  logoLetters: {
    display: 'block',
    flexShrink: 0,
    width: '80px',
    height: '21.5px',
    marginLeft: '-3px',
    marginBottom: '1px',
    backgroundColor: 'currentColor',
    maskImage: "url('/omoni.svg')",
    maskRepeat: 'no-repeat',
    maskSize: '100% 100%',
  },
  logoName: {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
  header: {
    position: 'sticky',
    top: 0,
    zIndex: 20,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: `color-mix(in srgb, ${tokens.colorNeutralBackground3} 85%, transparent)`,
    backdropFilter: 'saturate(180%) blur(12px)',
  },
  // The home page's header (#571): the hero starts under it, so the sky reaches the top of the page.
  heroHeader: {
    marginBottom: `calc(-${BAR_HEIGHT}px - ${tokens.strokeWidthThin})`,
    transitionProperty: 'background-color, border-color, backdrop-filter',
    transitionDuration: tokens.durationNormal,
    transitionTimingFunction: tokens.curveEasyEase,
  },
  // Over the hero, at the top of the page: no bar at all, only the logo, the glass pill and the calls to action.
  overHero: {
    borderBottomColor: 'transparent',
    backgroundColor: 'transparent',
    backdropFilter: 'none',
  },
  // Over the hero once the page scrolls: a frosted glass bar, so the hero's words pass under it blurred.
  glassBar: {
    borderBottomColor: HERO_LOOK.glassLine,
    backgroundColor: HERO_LOOK.bar,
    backdropFilter: 'saturate(140%) blur(14px)',
  },
  heroBar: {
    maxWidth: 'none',
    padding: `0 ${HERO_GUTTER}`,
    '@media (min-width: 640px)': { padding: `0 ${HERO_GUTTER}` },
  },
  heroNav: { flexGrow: 1, justifyContent: 'flex-end', gap: tokens.spacingHorizontalS },
  inkText: { color: HERO_LOOK.ink },
  // The section links, GitHub and Install, in one pill: glass over the hero, a quiet outline below it.
  pill: {
    display: 'none',
    alignItems: 'center',
    gap: '2px',
    margin: '0 auto',
    padding: '4px 6px',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground1,
    [`@media ${WIDE_SCREEN}`]: { display: 'inline-flex' },
  },
  glassPill: {
    ...shorthands.borderColor(HERO_LOOK.glassLine),
    backgroundColor: HERO_LOOK.glass,
    backdropFilter: 'blur(10px)',
  },
  pillLink: { borderRadius: tokens.borderRadiusCircular },
  glassLink: {
    color: HERO_LOOK.ink,
    fontWeight: tokens.fontWeightMedium,
    ':hover': { backgroundColor: HERO_LOOK.glassHover, color: HERO_LOOK.ink },
    ':active': { backgroundColor: HERO_LOOK.glassHover },
  },
  // Sign in and the phone's menu button over the hero: the same glass, so the ink reads on the deep blue of the sky.
  glassButton: {
    border: `${tokens.strokeWidthThin} solid ${HERO_LOOK.glassLine}`,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: HERO_LOOK.glass,
    color: HERO_LOOK.ink,
    backdropFilter: 'blur(10px)',
    ':hover': { backgroundColor: HERO_LOOK.glassHover, color: HERO_LOOK.ink },
    ':active': { backgroundColor: HERO_LOOK.glassHover, color: HERO_LOOK.ink },
  },
  // The hero's way in, as an orange pill with an arrow, from 1024 px.
  cta: {
    display: 'none',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minHeight: '42px',
    padding: '5px 5px 5px 18px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: HERO_LOOK.cta,
    color: HERO_LOOK.ctaText,
    fontWeight: tokens.fontWeightSemibold,
    whiteSpace: 'nowrap',
    textDecorationLine: 'none',
    boxShadow: '0 10px 30px -12px rgba(201, 76, 28, 0.7)',
    ':hover': { backgroundColor: HERO_LOOK.ctaHover, color: HERO_LOOK.ctaText },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
    [`@media ${LARGE_SCREEN}`]: { display: 'inline-flex' },
  },
  ctaArrow: {
    display: 'grid',
    placeItems: 'center',
    width: '32px',
    height: '32px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: HERO_LOOK.ink,
    color: HERO_LOOK.ctaText,
  },
  bar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalL,
    boxSizing: 'border-box',
    maxWidth: '1152px',
    height: '64px',
    margin: '0 auto',
    padding: `0 ${tokens.spacingHorizontalL}`,
    '@media (min-width: 640px)': { padding: `0 ${tokens.spacingHorizontalXXL}` },
  },
  nav: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  // Section links only fit next to the logo on wider screens.
  wide: { display: 'none', [`@media ${WIDE_SCREEN}`]: { display: 'inline-flex' } },
  // The menu that holds them below 768 px.
  phone: { display: 'inline-flex', [`@media ${WIDE_SCREEN}`]: { display: 'none' } },
  account: { display: 'inline-flex', marginLeft: tokens.spacingHorizontalXS },
  footer: {
    marginTop: 'auto',
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  footerBar: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    boxSizing: 'border-box',
    maxWidth: '1152px',
    margin: '0 auto',
    padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalL}`,
    '@media (min-width: 640px)': {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXL}`,
    },
  },
  credits: { margin: 0 },
  footerNav: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalXL },
  footerLink: {
    color: 'inherit',
    textDecorationLine: 'none',
    borderRadius: tokens.borderRadiusSmall,
    ':hover': { color: tokens.colorNeutralForeground1, textDecorationLine: 'underline' },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
});

/**
 * The Xomoni logotype, linking home: the mark, which stands for the X, then the letters "omoni" (ADR-0054). Both are
 * pictures, so the link's name is the word itself, kept for screen readers. `className` adds to its look, such as the
 * hero's ink over the home page's sky.
 */
export function Logo({ className }: { className?: string } = {}) {
  const s = useStyles();
  return (
    <Link href="/" className={mergeClasses(s.logo, className)}>
      <Image src="/logo.png" alt="" width={32} height={32} priority />
      <span className={s.logoLetters} aria-hidden="true" data-logo-letters="" />
      <span className={s.logoName}>Xomoni</span>
    </Link>
  );
}

/** GitHub's mark, one `em` square like Fluent's icons; `className` can size it otherwise. */
export function GithubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width="1em" height="1em" fill="currentColor" className={className} aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/**
 * The home page's sections, as public pages link them: How it works, then the chapters of the founder's story (the
 * redesign of 2026-12-05) and privacy.
 */
const SECTIONS = [
  { href: '/#how', label: 'How it works' },
  { href: '/#brand-book', label: 'Brand book' },
  { href: '/#strategy', label: 'Content' },
  { href: '/#footprint', label: 'Footprint' },
  { href: '/#privacy', label: 'Privacy' },
] as const;

/** The home page's hero, for the header to take its look over it (#571): the hero's way in, its call to action. */
export interface HeaderHero {
  action: { label: string; href: string };
}

/** Whether the page is scrolled from its top; `false` on the server and while hydrating. */
function useScrolled(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('scroll', onChange, { passive: true });
      return () => window.removeEventListener('scroll', onChange);
    },
    () => window.scrollY > 0,
    () => false,
  );
}

/**
 * Whether the header is over the hero: from the first render (a page opens at its top), until the hero, marked
 * `data-hero`, has scrolled up past the bar. Off when the page has no hero.
 */
function useOverHero(enabled: boolean): boolean {
  const [over, setOver] = useState(true);
  useEffect(() => {
    if (!enabled) return;
    const hero = document.querySelector('[data-hero]');
    if (!hero || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setOver(Boolean(entry?.isIntersecting)), {
      rootMargin: `-${BAR_HEIGHT}px 0px 0px 0px`,
    });
    observer.observe(hero);
    return () => observer.disconnect();
  }, [enabled]);
  return enabled && over;
}

/**
 * Sticky, translucent site header. Every page gets the account corner (`HeaderAccount`): "Sign in" for visitors and
 * for a sign-in that still owes its code (#610), the dashboard and an account menu with "Sign out" for signed-in people. Public pages also link the home page's
 * sections, GitHub and *Install*; below 768 px those fold into one menu, which Fluent's `Menu` opens and closes with
 * the keyboard, keeping focus inside and returning it to the button (#242), and which closes once the screen is wide
 * enough for the links. Pages of the signed-in app (`app`) show only the account corner.
 *
 * The home page passes its `hero` (#571): the hero starts under the header, and while the header is over it, the links
 * sit in a glass pill, the words are the hero's ink, and from 1024 px the hero's way in is an orange pill beside
 * *Sign in*. At the top of the page there is no bar at all; once it scrolls, a frosted glass one. Past the hero, it is
 * the usual bar, with the links still in their pill. `data-look` says which: `clear`, `glass` or `bar`. The links,
 * their targets and the phone's menu are the same as on every other page.
 */
export function SiteHeader({ app = false, hero }: { app?: boolean; hero?: HeaderHero }) {
  const s = useStyles();
  const over = useOverHero(Boolean(hero));
  const scrolled = useScrolled();
  const link = hero ? mergeClasses(s.pillLink, over && s.glassLink) : s.wide;
  const links = (
    <>
      {SECTIONS.map((section) => (
        <ButtonLink key={section.href} href={section.href} appearance="subtle" className={link}>
          {section.label}
        </ButtonLink>
      ))}
      <ButtonLink href={GITHUB_URL} appearance="subtle" className={link}>
        GitHub
      </ButtonLink>
      <ButtonLink href={INSTALL_URL} appearance={hero ? 'subtle' : 'secondary'} className={link}>
        Install
      </ButtonLink>
    </>
  );
  return (
    <header
      className={mergeClasses(s.header, hero && s.heroHeader, over && (scrolled ? s.glassBar : s.overHero))}
      data-print="hide"
      data-look={hero ? (over ? (scrolled ? 'glass' : 'clear') : 'bar') : undefined}
    >
      <div className={mergeClasses(s.bar, hero && s.heroBar)}>
        <Logo className={over ? s.inkText : undefined} />
        <nav className={mergeClasses(s.nav, hero && s.heroNav)} aria-label="Main">
          {!app && (
            <>
              {hero ? <span className={mergeClasses(s.pill, over && s.glassPill)}>{links}</span> : links}
              <span className={s.phone}>
                <PhoneMenu buttonClassName={over ? s.glassButton : undefined} />
              </span>
            </>
          )}
          <span className={s.account}>
            <HeaderAccount signInClassName={over ? s.glassButton : undefined} />
          </span>
          {hero && (
            <Link href={hero.action.href} className={s.cta}>
              {hero.action.label}
              <span className={s.ctaArrow} aria-hidden>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  focusable="false"
                >
                  <path d="M3 8h10M9 4l4 4-4 4" />
                </svg>
              </span>
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

/**
 * The phone's menu: the home page's sections, *Install* and GitHub. `buttonClassName` adds to its button's look (the
 * home page's glass over the hero). A phone turned on its side, or a window made
 * wider, hides its button from 768 px; the menu then closes, rather than float over the logo beside the header's own
 * links (#345).
 */
function PhoneMenu({ buttonClassName }: { buttonClassName?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const wide = window.matchMedia(WIDE_SCREEN);
    const close = () => {
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, []);
  return (
    <Menu positioning="below-end" open={open} onOpenChange={(_, data) => setOpen(data.open)}>
      <MenuTrigger disableButtonEnhancement>
        <Button appearance="subtle" icon={<Navigation24Regular />} aria-label="Menu" className={buttonClassName} />
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {SECTIONS.map((section) => (
            <MenuItemLink key={section.href} href={section.href}>
              {section.label}
            </MenuItemLink>
          ))}
          <MenuItemLink href={INSTALL_URL}>Install</MenuItemLink>
          <MenuItemLink href={GITHUB_URL}>GitHub</MenuItemLink>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

/**
 * Site footer: credits, and every page a visitor may look for (#242). The plans, the terms of sale and the refund
 * policy are listed only while the server shows them (`BILLING_PAGES`, #420, #422).
 */
export function SiteFooter() {
  const s = useStyles();
  const billing = useBillingPages();
  const link = (href: string, label: string) =>
    href.startsWith('/') ? (
      <Link href={href} className={s.footerLink}>
        {label}
      </Link>
    ) : (
      <a href={href} className={s.footerLink}>
        {label}
      </a>
    );
  return (
    <footer className={s.footer} data-print="hide">
      <div className={s.footerBar}>
        <p className={s.credits}>
          © 2026 {link('https://github.com/pirdehi', 'Omid Pirdehi')} · MIT license · Not affiliated with X Corp.
        </p>
        <nav className={s.footerNav} aria-label="Site">
          {link(INSTALL_URL, 'Install')}
          {billing && link('/pricing', 'Plans')}
          {link(RELEASES_URL, 'What’s new')}
          {link('/algorithm', 'Algorithm digest')}
          {link('/risks', 'Risks')}
          {link('/privacy', 'Privacy')}
          {link('/terms', 'Terms')}
          {billing && link('/terms-of-sale', 'Terms of sale')}
          {billing && link('/refunds', 'Refunds')}
          {link(SECURITY_URL, 'Security')}
          {link(ISSUES_URL, 'Support')}
          {link(GITHUB_URL, 'GitHub')}
        </nav>
      </div>
    </footer>
  );
}
