// The brand book's fifteen fonts (#566, `domain/fonts.ts`), self-hosted with `next/font`: the build fetches each
// family's files once and serves them from xomoni.com (`/_next/static/media/`, the CSP's `font-src 'self'`), so no
// visitor's browser ever asks Google or another font service. Only the pages that draw the book import this module,
// so only their CSS declares these faces; and none is preloaded, so a browser downloads a family's file only once
// text is drawn in it, such as the two fonts of a person's book. Every family is under the SIL Open Font License 1.1
// (`licenses/fonts/`, `THIRD-PARTY-NOTICES.md`).
//
// A stored name is only ever a key into this map: what reaches a style is the family `next/font` generated, never the
// stored text.
import {
  EB_Garamond,
  Fraunces,
  IBM_Plex_Sans,
  Inter,
  Lora,
  Manrope,
  Merriweather,
  Montserrat,
  Nunito,
  Oswald,
  Playfair_Display,
  Source_Sans_3,
  Source_Serif_4,
  Space_Grotesk,
  Work_Sans,
} from 'next/font/google';
import type { BrandFontName } from '../domain/fonts';

// `next/font` needs each call at the module's top level, with its options written out.
const playfairDisplay = Playfair_Display({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['serif'] });
const ebGaramond = EB_Garamond({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['serif'] });
const lora = Lora({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['serif'] });
const merriweather = Merriweather({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['serif'] });
const sourceSerif4 = Source_Serif_4({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['serif'] });
const inter = Inter({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });
const sourceSans3 = Source_Sans_3({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });
const ibmPlexSans = IBM_Plex_Sans({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });
const workSans = Work_Sans({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });
const manrope = Manrope({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });
const montserrat = Montserrat({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });
const nunito = Nunito({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });
const fraunces = Fraunces({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['serif'] });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });
const oswald = Oswald({ subsets: ['latin'], display: 'swap', preload: false, fallback: ['sans-serif'] });

/** Each font's CSS `font-family`, as `next/font` generated it, by its name in the list. */
const FAMILIES: Readonly<Record<BrandFontName, string>> = {
  'Playfair Display': playfairDisplay.style.fontFamily,
  'EB Garamond': ebGaramond.style.fontFamily,
  Lora: lora.style.fontFamily,
  Merriweather: merriweather.style.fontFamily,
  'Source Serif 4': sourceSerif4.style.fontFamily,
  Inter: inter.style.fontFamily,
  'Source Sans 3': sourceSans3.style.fontFamily,
  'IBM Plex Sans': ibmPlexSans.style.fontFamily,
  'Work Sans': workSans.style.fontFamily,
  Manrope: manrope.style.fontFamily,
  Montserrat: montserrat.style.fontFamily,
  Nunito: nunito.style.fontFamily,
  Fraunces: fraunces.style.fontFamily,
  'Space Grotesk': spaceGrotesk.style.fontFamily,
  Oswald: oswald.style.fontFamily,
};

/** The CSS `font-family` that draws text in `font`, self-hosted. */
export function fontFamilyOf(font: BrandFontName): string {
  return FAMILIES[font];
}
