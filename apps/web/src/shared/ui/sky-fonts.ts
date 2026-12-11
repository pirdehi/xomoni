// Sky material's three fonts (ADR-0064), self-hosted with `next/font` as the brand book's are (#566): the build fetches
// the files once and xomoni.com serves them from `/_next/static/media/`, so no visitor's browser asks Google or any
// other font service (the CSP's `font-src 'self'`). Gloock (400 only) is for display text of 32 px and up, Onest
// (variable) for everything else, Vazirmatn (variable) for Persian. All three are under the SIL Open Font License 1.1
// (`licenses/fonts/`, `THIRD-PARTY-NOTICES.md`). Gloock and Onest are preloaded: the home page's first words are in
// them. Vazirmatn isn't: its Arabic files load only when a page shows Persian.
import { Gloock, Onest, Vazirmatn } from 'next/font/google';

// `next/font` needs each call at the module's top level, with its options written out.
const gloock = Gloock({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sky-display',
  fallback: ['Georgia', 'serif'],
});
const onest = Onest({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sky-ui',
  fallback: ['system-ui', 'sans-serif'],
});
const vazirmatn = Vazirmatn({
  subsets: ['arabic', 'latin'],
  display: 'swap',
  preload: false,
  variable: '--font-sky-fa',
  fallback: ['system-ui', 'sans-serif'],
});

/**
 * The classes that declare Sky material's fonts as the CSS variables `sky.css` reads (`--font-sky-display`,
 * `--font-sky-ui`, `--font-sky-fa`). The root layout puts them on `<html>`, so every page and component has them.
 */
export const SKY_FONT_CLASSES = `${gloock.variable} ${onest.variable} ${vazirmatn.variable}`;

/**
 * The interface's font stack for Fluent's theme: Onest as `next/font` named it, Vazirmatn for Persian, then the
 * system's. Equal to `sky.css`'s `--sky-font-ui`, written out because a theme token is set before any CSS variable is.
 */
export const SKY_UI_FONT = `var(--font-sky-ui), var(--font-sky-fa), system-ui, sans-serif`;

/** The display font stack, Gloock, for words of 32 px and up only. */
export const SKY_DISPLAY_FONT = `var(--font-sky-display), Georgia, serif`;
