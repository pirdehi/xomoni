'use client';
// The header and footer of every page, on Fluent UI tokens (ADR-0019). On a phone, the header's links fold into one
// menu (#242). On the home page, the header takes the painting's look all the way down (#571, #612, ADR-0053).
import {
  Button,
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItemLink,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import { ChevronDown16Regular, Navigation24Regular } from '@fluentui/react-icons';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { GITHUB_URL, INSTALL_URL, ISSUES_URL, RELEASES_URL, SECURITY_URL } from '@/shared/config/site';
import { useBillingPages } from './billing-pages';
import { HeaderAccount } from './header-account';
import { ButtonLink } from './links';
import { useSession } from './use-session';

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
 * The painting's colours, which the home page's header takes all the way down (#571, ADR-0053): the same in light and
 * dark, as the sky is. The orange is the hero's call to action's, deepened from the concept's #e8622c so its cream words
 * read at 4.6:1. At the top, the light glass is light enough for the ink to read on the sky. Once the page scrolls, the
 * bar is smoked glass: the painting's night (the phone dock's shade, `home-story.module.css`) at two thirds, dark
 * enough that cream words read at 4.5:1 over the palest cloud behind them, and its pill and buttons only outlined on it, so they don't
 * lighten it.
 */
const HERO_LOOK = {
  ink: '#10302a',
  cream: '#fff8ee',
  glass: 'rgba(255, 255, 255, 0.34)',
  glassHover: 'rgba(255, 255, 255, 0.55)',
  glassLine: 'rgba(255, 255, 255, 0.55)',
  smoke: 'rgba(20, 26, 58, 0.66)',
  smokeGlass: 'rgba(255, 248, 238, 0.03)',
  smokeHover: 'rgba(255, 248, 238, 0.16)',
  smokeLine: 'rgba(255, 248, 238, 0.2)',
  cta: '#c24a1c',
  ctaHover: '#a83e15',
  ctaText: '#fff8ee',
} as const;

/**
 * The Services menu's glass, from the home page's painting: its cream, its ink, the medallions' gold. Literal, as
 * `HERO_LOOK` is: the painting is the same in light and dark (ADR-0053). Ink on the cream glass reads at over 12:1.
 */
const SERVICES_LOOK = {
  ink: '#10302a',
  glass: 'rgba(255, 250, 240, 0.9)',
  glassLine: 'rgba(255, 255, 255, 0.9)',
  shadow: '0 34px 70px -30px rgba(20, 26, 58, 0.55)',
  lit: 'rgba(255, 255, 255, 0.92)',
  litShadow: '0 10px 24px -16px rgba(16, 48, 42, 0.45)',
  gold: 'radial-gradient(circle at 40% 35%, #fff7e2, #f2cf8c)',
  goldLine: '#edd29a',
} as const;

/**
 * A deeper sky behind the logo at the top of the home page: the painting's night, as a zenith over the logo's corner
 * only, so its colours and its cream letters stand out from the blue sky and the clouds. Strongest in the corner,
 * eased out before the hero's first words; its stops follow an ease-out, so it has no edge. `alphas` are the night's
 * strength at 0, 25, 50, 70 and 86 % of the way out.
 */
function zenith(alphas: readonly [number, number, number, number, number]): string {
  const stops = [0, 25, 50, 70, 86].map((at, i) => `rgba(20, 26, 58, ${alphas[i]}) ${at}%`);
  return ['radial-gradient(ellipse 100% 100% at 0 0', ...stops, 'rgba(20, 26, 58, 0) 100%)'].join(', ');
}

/** The zenith on a phone or a tablet, where the logo sits close to the hero's first words. */
const ZENITH = zenith([0.56, 0.48, 0.32, 0.16, 0.05]);

/**
 * The zenith from the width where the header's links show (`WIDE_SCREEN`): deeper, as the founder asked on 2026-12-07,
 * since the logo is small against a wide sky there and the hero's words start well below it.
 */
const ZENITH_WIDE = zenith([0.74, 0.64, 0.46, 0.25, 0.08]);

/** The hero's horizontal gutter, so the header's logo lines up with the hero's words (#571). */
const HERO_GUTTER = 'clamp(16px, 5.6vw, 80px)';

const useStyles = makeStyles({
  // In the page's flow at its very top, taking no room: see `SiteHeader`.
  top: { display: 'block', height: 0, overflow: 'hidden' },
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
  // The home page's header (#571): the hero starts under it, so the sky reaches the top of the page. Its `::before` is
  // the zenith behind the logo, shown only at the top.
  heroHeader: {
    marginBottom: `calc(-${BAR_HEIGHT}px - ${tokens.strokeWidthThin})`,
    transitionProperty: 'background-color, border-color, backdrop-filter',
    transitionDuration: tokens.durationNormal,
    transitionTimingFunction: tokens.curveEasyEase,
    '::before': {
      content: '""',
      position: 'absolute',
      top: 0,
      left: 0,
      zIndex: -1,
      width: `calc(${HERO_GUTTER} + clamp(260px, 34vw, 520px))`,
      height: 'clamp(104px, 11vw, 168px)',
      backgroundImage: ZENITH,
      pointerEvents: 'none',
      opacity: 0,
      transitionProperty: 'opacity',
      transitionDuration: tokens.durationNormal,
      transitionTimingFunction: tokens.curveEasyEase,
    },
    [`@media ${WIDE_SCREEN}`]: { '::before': { backgroundImage: ZENITH_WIDE } },
  },
  // At the top of the page: no bar at all, only the logo on its zenith, the glass pill and the calls to action.
  clear: {
    borderBottomColor: 'transparent',
    backgroundColor: 'transparent',
    backdropFilter: 'none',
    '::before': { opacity: 1 },
  },
  // Once the page scrolls, all the way down: a bar of smoked glass, so the painting passes under it blurred and darkened,
  // never a bar of the theme's own (#612).
  smokeBar: {
    borderBottomColor: HERO_LOOK.smokeLine,
    backgroundColor: HERO_LOOK.smoke,
    backdropFilter: 'saturate(160%) blur(16px)',
  },
  heroBar: {
    maxWidth: 'none',
    padding: `0 ${HERO_GUTTER}`,
    '@media (min-width: 640px)': { padding: `0 ${HERO_GUTTER}` },
  },
  heroNav: { flexGrow: 1, justifyContent: 'flex-end', gap: tokens.spacingHorizontalS },
  // The logo on the home page: cream letters, on the zenith at the top and on the smoked glass below, with a soft
  // shadow at the top that keeps the mark off a cloud passing behind it.
  heroLogo: { color: HERO_LOOK.cream },
  logoLift: { filter: 'drop-shadow(0 1px 2px rgba(20, 26, 58, 0.45))' },
  // The section links, GitHub and Install, in one pill: glass over the sky at the top, outlined on the smoked bar.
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
  smokePill: {
    ...shorthands.borderColor(HERO_LOOK.smokeLine),
    backgroundColor: HERO_LOOK.smokeGlass,
  },
  pillLink: { borderRadius: tokens.borderRadiusCircular },
  glassLink: {
    color: HERO_LOOK.ink,
    fontWeight: tokens.fontWeightMedium,
    ':hover': { backgroundColor: HERO_LOOK.glassHover, color: HERO_LOOK.ink },
    ':active': { backgroundColor: HERO_LOOK.glassHover },
    ':hover:active': { backgroundColor: HERO_LOOK.glassHover, color: HERO_LOOK.ink },
  },
  smokeLink: {
    color: HERO_LOOK.cream,
    fontWeight: tokens.fontWeightMedium,
    ':hover': { backgroundColor: HERO_LOOK.smokeHover, color: HERO_LOOK.cream },
    ':active': { backgroundColor: HERO_LOOK.smokeHover },
    ':hover:active': { backgroundColor: HERO_LOOK.smokeHover, color: HERO_LOOK.cream },
  },
  // Sign in, Dashboard and the phone's menu button at the top: the same glass, so the ink reads on the deep blue of the
  // sky.
  glassButton: {
    border: `${tokens.strokeWidthThin} solid ${HERO_LOOK.glassLine}`,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: HERO_LOOK.glass,
    color: HERO_LOOK.ink,
    backdropFilter: 'blur(10px)',
    ':hover': { backgroundColor: HERO_LOOK.glassHover, color: HERO_LOOK.ink },
    ':active': { backgroundColor: HERO_LOOK.glassHover, color: HERO_LOOK.ink },
    ':hover:active': { backgroundColor: HERO_LOOK.glassHover, color: HERO_LOOK.ink },
  },
  // The same three on the smoked bar: outlined in cream, never Fluent's blue.
  smokeButton: {
    border: `${tokens.strokeWidthThin} solid ${HERO_LOOK.smokeLine}`,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: HERO_LOOK.smokeGlass,
    color: HERO_LOOK.cream,
    ':hover': { backgroundColor: HERO_LOOK.smokeHover, color: HERO_LOOK.cream },
    ':active': { backgroundColor: HERO_LOOK.smokeHover, color: HERO_LOOK.cream },
    ':hover:active': { backgroundColor: HERO_LOOK.smokeHover, color: HERO_LOOK.cream },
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
  // The Services button, sized as the links beside it rather than as Fluent's default button.
  servicesButton: { minWidth: 'auto', fontWeight: tokens.fontWeightSemibold },
  // The Services menu on the painting's glass (the founder's sketch of 2026-12-11): cream frosted glass with deep round
  // corners, each service only its gold medallion and its name, in the site's font. The same on every page and in
  // both themes, as the painting's header is (ADR-0053).
  servicesPopover: {
    width: '260px',
    boxSizing: 'border-box',
    padding: '8px',
    border: `${tokens.strokeWidthThin} solid ${SERVICES_LOOK.glassLine}`,
    borderRadius: '24px',
    backgroundColor: SERVICES_LOOK.glass,
    backdropFilter: 'blur(20px) saturate(150%)',
    boxShadow: SERVICES_LOOK.shadow,
  },
  servicesList: { gap: '2px' },
  serviceItem: {
    height: 'auto',
    minHeight: '64px',
    padding: '10px 12px',
    borderRadius: '18px',
    backgroundColor: 'transparent',
    color: SERVICES_LOOK.ink,
    fontSize: '15px',
    fontWeight: tokens.fontWeightMedium,
    ':hover': { backgroundColor: SERVICES_LOOK.lit, color: SERVICES_LOOK.ink, boxShadow: SERVICES_LOOK.litShadow },
    ':focus-visible': { backgroundColor: SERVICES_LOOK.lit, color: SERVICES_LOOK.ink },
    ':hover:active': { backgroundColor: SERVICES_LOOK.lit, color: SERVICES_LOOK.ink },
  },
  serviceRow: { display: 'flex', alignItems: 'center', gap: '14px' },
  medallion: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: '44px',
    height: '44px',
    borderRadius: '50%',
    border: `${tokens.strokeWidthThin} solid ${SERVICES_LOOK.goldLine}`,
    backgroundImage: SERVICES_LOOK.gold,
    color: SERVICES_LOOK.ink,
  },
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
 * cream letters over the home page's painting.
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
 * The home page's sections that public pages link: How it works and privacy. The chapters in between (the brand book,
 * the strategy and the footprint) are the services' pages since #638, under *Services*.
 */
const SECTIONS = [
  { href: '/#how', label: 'How it works' },
  { href: '/#privacy', label: 'Privacy' },
] as const;

/**
 * The hero's way in, as the header's orange pill, for visitors only. A signed-in person, who has an account, sees the
 * account corner's *Dashboard* instead; so does a page still reading the session, so a signed-in person never sees it
 * flash. The session only decides what is shown (`useSession`).
 */
function HeroWayIn({ action }: { action: HeaderHero['action'] }) {
  const s = useStyles();
  const person = useSession();
  if (person !== null) return null;
  return (
    <Link href={action.href} className={s.cta}>
      {action.label}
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
  );
}

/**
 * The *Services* menu (#638), in the journey's order: each service is only its emblem and its name, and the menu
 * lists only the services there are (the founder, 2026-12-11), so it has no line under each name and no link to the
 * hub; a new service is a new row. The addresses and names are `modules/landing/domain/services.ts`' own, which
 * `shared/` may not import: `services-page.test.tsx` holds the two the same.
 */
export const SERVICE_MENU = {
  label: 'Services',
  items: [
    { href: '/services/brand-book', label: 'Brand book', emblem: 'book' },
    { href: '/services/footprint', label: 'Footprint', emblem: 'footprint' },
    { href: '/services/planning', label: 'Planning', emblem: 'plan' },
  ],
} as const;

/** Each service's emblem, in ink on a 32-unit square: an open book, two footprints, a calendar with a tick. */
const SERVICE_EMBLEMS: Readonly<Record<(typeof SERVICE_MENU.items)[number]['emblem'], readonly string[]>> = {
  book: [
    'M16 9.5c-2.8-2-6.4-2.6-10-2v15.6c3.6-.6 7.2 0 10 2 2.8-2 6.4-2.6 10-2V7.5c-3.6-.6-7.2 0-10 2z',
    'M16 9.5v15.6M9.4 12.4c1.6 0 3 .3 4.2.9M9.4 16.2c1.6 0 3 .3 4.2.9',
  ],
  footprint: [
    'M10.5 6.5c2 0 3 2.4 3 5s-1.2 4.4-3 4.4-3-1.8-3-4.4 1-5 3-5zM10.7 19.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z',
    'M21.5 9.5c2 0 3 2.4 3 5s-1.2 4.4-3 4.4-3-1.8-3-4.4 1-5 3-5zM21.3 22.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z',
  ],
  plan: ['M6 9h20v17H6zM6 14h20', 'M11 6v5M21 6v5M11 20l3 3 6-6'],
};

/** A service's emblem in its gold medallion; decorative, as the name beside it says what the row is. */
function ServiceEmblem({ emblem, className }: { emblem: keyof typeof SERVICE_EMBLEMS; className: string }) {
  return (
    <span className={className} aria-hidden>
      <svg
        width="22"
        height="22"
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {SERVICE_EMBLEMS[emblem].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}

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
 * Sticky, translucent site header. Every page gets the account corner (`HeaderAccount`): "Sign in" for visitors and
 * for a sign-in that still owes its code (#610), the dashboard and an account menu with "Sign out" for signed-in people. Public pages also link the home page's
 * sections, GitHub and *Install*; below 768 px those fold into one menu, which Fluent's `Menu` opens and closes with
 * the keyboard, keeping focus inside and returning it to the button (#242), and which closes once the screen is wide
 * enough for the links. Pages of the signed-in app (`app`) show only the account corner.
 *
 * The home page passes its `hero` (#571): the hero starts under the header, the links sit in a pill, the logo's letters
 * are cream, and from 1024 px the hero's way in is an orange pill beside *Sign in*, for visitors only: a signed-in
 * person has an account already, so the account corner's *Dashboard* is their way in (`HeroWayIn`). The home page is painted all the way
 * down (ADR-0056), so the header keeps the painting's look all the way down, in light and dark alike (#612). At the top
 * of the page there is no bar at all: a deeper sky behind the logo, and the pill, *Sign in* and the menu button in light
 * glass with the hero's ink. Once the page scrolls, a bar of smoked glass, with the pill and the buttons outlined in
 * cream on it. `data-look` says which: `clear` or `smoke`. The links, their targets and the phone's menu are the same
 * as on every other page.
 *
 * Just before it, a marker of no height (`data-page-top`) stays in the page's flow, so a link followed from far down a
 * page opens the next page at its top: Next.js scrolls only when none of a page's first elements is in view, and a
 * sticky header always is (#617).
 *
 * A page for someone with no account and nothing to sign in to, such as the form a rater opens from their link (#619),
 * passes `bare`: the logo alone, like a checkout page, with no links, *Install* or account corner, and no look up of a
 * session. It keeps the same marker.
 */
export function SiteHeader({ app = false, hero, bare = false }: { app?: boolean; hero?: HeaderHero; bare?: boolean }) {
  const s = useStyles();
  const scrolled = useScrolled();
  if (bare)
    return (
      <>
        <span className={s.top} aria-hidden data-page-top="" />
        <header className={s.header} data-print="hide">
          <div className={s.bar}>
            <Logo />
          </div>
        </header>
      </>
    );
  const look = hero ? (scrolled ? 'smoke' : 'clear') : undefined;
  const clear = look === 'clear';
  const smoke = look === 'smoke';
  const button = clear ? s.glassButton : smoke ? s.smokeButton : undefined;
  const link = hero ? mergeClasses(s.pillLink, clear && s.glassLink, smoke && s.smokeLink) : s.wide;
  const [how, privacy] = SECTIONS;
  const links = (
    <>
      <ButtonLink href={how.href} appearance="subtle" className={link}>
        {how.label}
      </ButtonLink>
      <ServicesMenu className={mergeClasses(link, s.servicesButton)} />
      <ButtonLink href={privacy.href} appearance="subtle" className={link}>
        {privacy.label}
      </ButtonLink>
      <ButtonLink href={GITHUB_URL} appearance="subtle" className={link}>
        GitHub
      </ButtonLink>
      <ButtonLink href={INSTALL_URL} appearance={hero ? 'subtle' : 'secondary'} className={link}>
        Install
      </ButtonLink>
    </>
  );
  return (
    <>
      {/* The page's top, for Next.js's scroll on a move between pages (#617). It scrolls a page back to its top only
          when none of the page's first elements is in view, and the sticky header always is, at the top: so a link
          followed from far down opened the next page part way down, under the header. This marker isn't sticky. */}
      <span className={s.top} aria-hidden data-page-top="" />
      <header
        className={mergeClasses(s.header, hero && s.heroHeader, clear && s.clear, smoke && s.smokeBar)}
        data-print="hide"
        data-look={look}
      >
        <div className={mergeClasses(s.bar, hero && s.heroBar)}>
          <Logo className={hero ? mergeClasses(s.heroLogo, clear && s.logoLift) : undefined} />
          <nav className={mergeClasses(s.nav, hero && s.heroNav)} aria-label="Main">
            {!app && (
              <>
                {hero ? (
                  <span className={mergeClasses(s.pill, clear && s.glassPill, smoke && s.smokePill)}>{links}</span>
                ) : (
                  links
                )}
                <span className={s.phone}>
                  <PhoneMenu buttonClassName={button} />
                </span>
              </>
            )}
            <span className={s.account}>
              <HeaderAccount buttonClassName={button} />
            </span>
            {hero && <HeroWayIn action={hero.action} />}
          </nav>
        </div>
      </header>
    </>
  );
}

/**
 * The *Services* menu (#638): a button that opens the three services on the painting's glass, each its emblem and
 * its name.
 * Fluent's `Menu` opens it with Enter, Space or the down arrow, moves through it with the arrows, and closes it with
 * Escape, giving focus back to the button. `className` gives the button the look of the header's links around it.
 */
function ServicesMenu({ className }: { className?: string }) {
  const s = useStyles();
  return (
    <Menu positioning="below">
      <MenuTrigger disableButtonEnhancement>
        <Button
          appearance="subtle"
          icon={<ChevronDown16Regular />}
          iconPosition="after"
          className={className}
          data-services-menu=""
        >
          {SERVICE_MENU.label}
        </Button>
      </MenuTrigger>
      <MenuPopover className={s.servicesPopover}>
        <MenuList className={s.servicesList}>
          {SERVICE_MENU.items.map((item) => (
            <MenuItemLink key={item.href} href={item.href} className={s.serviceItem}>
              <span className={s.serviceRow}>
                <ServiceEmblem emblem={item.emblem} className={s.medallion} />
                {item.label}
              </span>
            </MenuItemLink>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

/**
 * The phone's menu: How it works, the services under their own heading, privacy, *Install* and GitHub. `buttonClassName` adds to its button's look (the
 * home page's glass at the top, its smoked glass below). A phone turned on its side, or a window made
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
          <MenuItemLink href={SECTIONS[0].href}>{SECTIONS[0].label}</MenuItemLink>
          <MenuDivider />
          <MenuGroup>
            <MenuGroupHeader>{SERVICE_MENU.label}</MenuGroupHeader>
            {SERVICE_MENU.items.map((item) => (
              <MenuItemLink key={item.href} href={item.href}>
                {item.label}
              </MenuItemLink>
            ))}
          </MenuGroup>
          <MenuDivider />
          <MenuItemLink href={SECTIONS[1].href}>{SECTIONS[1].label}</MenuItemLink>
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
