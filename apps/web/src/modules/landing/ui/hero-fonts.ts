// The hero's two fonts (#571), self-hosted with `next/font` as the brand book's are (#566): the build fetches the files
// once and xomoni.com serves them from `/_next/static/media/`, so no visitor's browser asks Google or any other font
// service (the CSP's `font-src 'self'`). The brand book's loader (`modules/brand/ui/fonts.ts`) doesn't fit here: its
// Fraunces has only the weight axis and no italic, and the questions need Fraunces' softness (`SOFT` 100), its optical
// size and its italic, as the approved concept sets them. Both are preloaded: the questions are the page's first words.
// Fraunces and Inter are under the SIL Open Font License 1.1 (`licenses/fonts/`, `THIRD-PARTY-NOTICES.md`).
import { Fraunces, Inter } from 'next/font/google';

// `next/font` needs each call at the module's top level, with its options written out.
const fraunces = Fraunces({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['SOFT', 'WONK', 'opsz'],
  display: 'swap',
  variable: '--font-hero-serif',
  fallback: ['Georgia', 'serif'],
});
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-hero-sans',
  fallback: ['system-ui', 'sans-serif'],
});

/**
 * The classes that declare the hero's fonts as CSS variables, `--font-hero-serif` (Fraunces, the questions) and
 * `--font-hero-sans` (Inter, the text), for the hero's own styles to use. Put them on the hero's root.
 */
export const HERO_FONT_CLASSES = `${fraunces.variable} ${inter.variable}`;
