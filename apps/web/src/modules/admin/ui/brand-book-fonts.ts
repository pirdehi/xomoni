// The typefaces Xomoni's brand book draws its specimens in (#599), self-hosted with `next/font` as the brand book's
// and the site's are (#566, #645): the build fetches the files once and xomoni.com serves them, so no browser asks a
// font service (the CSP's `font-src 'self'`). Outfit is loaded here, not preloaded: only this console page draws it.
// Gloock, Onest and Vazirmatn are Sky material's (ADR-0064), already declared by the root layout as CSS variables
// (`shared/ui/sky-fonts.ts`). All are under the SIL Open Font License 1.1 (`licenses/fonts/`, `THIRD-PARTY-NOTICES.md`).
import { Outfit } from 'next/font/google';
import type { TypefaceId } from '../domain/brand-book';

// `next/font` needs each call at the module's top level, with its options written out.
const outfit = Outfit({ subsets: ['latin'], weight: '500', display: 'swap', preload: false, fallback: ['sans-serif'] });

/** The font family each typeface's specimen is drawn in: the family `next/font` generated, then its fallbacks. */
export const TYPEFACE_FAMILIES: Readonly<Record<TypefaceId, string>> = {
  outfit: outfit.style.fontFamily,
  gloock: 'var(--font-sky-display), Georgia, serif',
  onest: 'var(--font-sky-ui), system-ui, sans-serif',
  vazirmatn: 'var(--font-sky-fa), system-ui, sans-serif',
};
