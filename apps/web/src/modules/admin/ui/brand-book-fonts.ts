// The typefaces Xomoni's brand book draws its specimens in (#599), self-hosted with `next/font` as the brand book's
// and the hero's are (#566, #571): the build fetches the files once and xomoni.com serves them, so no browser asks a
// font service (the CSP's `font-src 'self'`). None is preloaded: only this console page draws them. Geist and Geist
// Mono are the site's own, already declared by the root layout as CSS variables. All are under the SIL Open Font
// License 1.1 (`licenses/fonts/`, `THIRD-PARTY-NOTICES.md`).
import { Fraunces, Inter, Outfit } from 'next/font/google';
import type { TypefaceId } from '../domain/brand-book';

// `next/font` needs each call at the module's top level, with its options written out.
const outfit = Outfit({ subsets: ['latin'], weight: '500', display: 'swap', preload: false, fallback: ['sans-serif'] });
const fraunces = Fraunces({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['Georgia', 'serif'] });
const inter = Inter({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['system-ui', 'sans-serif'] });

/** The font family each typeface's specimen is drawn in: the family `next/font` generated, then its fallbacks. */
export const TYPEFACE_FAMILIES: Readonly<Record<TypefaceId, string>> = {
  outfit: outfit.style.fontFamily,
  geist: 'var(--font-geist-sans), system-ui, sans-serif',
  'geist-mono': 'var(--font-geist-mono), ui-monospace, monospace',
  fraunces: fraunces.style.fontFamily,
  inter: inter.style.fontFamily,
};
