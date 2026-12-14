// Your journey's lettering (#736): IM Fell English and its small capitals, the old printer's type the map's names and
// cartouches are set in, as the founder approved the chart on 2026-12-14. Self-hosted with `next/font`, as Sky
// material's fonts are (`shared/ui/sky-fonts.ts`): the build fetches the files once and xomoni.com serves them from
// `/_next/static/media/`, so no visitor's browser asks Google (the CSP's `font-src 'self'`). Both are under the SIL Open
// Font License 1.1 (`licenses/fonts/`, `THIRD-PARTY-NOTICES.md`). Not preloaded: only the journey page draws them.
import { IM_Fell_English, IM_Fell_English_SC } from 'next/font/google';

// `next/font` needs each call at the module's top level, with its options written out.
const fell = IM_Fell_English({
  weight: '400',
  style: ['normal', 'italic'],
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-journey-fell',
  fallback: ['Georgia', 'serif'],
});
const fellSc = IM_Fell_English_SC({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-journey-fell-sc',
  fallback: ['Georgia', 'serif'],
});

/**
 * The classes that declare the map's two faces as the CSS variables its modules read (`--font-journey-fell`,
 * `--font-journey-fell-sc`), for the journey's root.
 */
export const JOURNEY_FONT_CLASSES = `${fell.variable} ${fellSc.variable}`;
