// Stands in for `next/font/google` in unit tests (aliased in vitest.config.mts). Next.js's compiler replaces each
// loader call at build time; outside it, the real module only throws. Each fake loader returns what the compiled one
// does, `{ className, style: { fontFamily } }`, with the family's own name first in the stack, so a component test can
// tell which font a specimen is drawn in. A loader given a `variable` returns its class as `variable` too, as the
// compiled one does for the CSS-variable method (the hero's fonts, #571).

/** The options a test sees a loader called with (the real ones take more; the fake reads only the fallbacks). */
interface FontOptions {
  readonly fallback?: readonly string[];
  readonly variable?: string;
}

/** A loader for `family`, as the compiled one returns it. */
function loader(family: string) {
  return (options: FontOptions = {}) => {
    const className = `font-${family.toLowerCase().replace(/\s+/g, '-')}`;
    return {
      className,
      style: { fontFamily: [`'${family}'`, ...(options.fallback ?? [])].join(', ') },
      variable: `${className}-variable`,
    };
  };
}

/** Playfair Display. */
export const Playfair_Display = loader('Playfair Display');
/** EB Garamond. */
export const EB_Garamond = loader('EB Garamond');
/** Lora. */
export const Lora = loader('Lora');
/** Merriweather. */
export const Merriweather = loader('Merriweather');
/** Source Serif 4. */
export const Source_Serif_4 = loader('Source Serif 4');
/** Inter. */
export const Inter = loader('Inter');
/** Source Sans 3. */
export const Source_Sans_3 = loader('Source Sans 3');
/** IBM Plex Sans. */
export const IBM_Plex_Sans = loader('IBM Plex Sans');
/** Work Sans. */
export const Work_Sans = loader('Work Sans');
/** Manrope. */
export const Manrope = loader('Manrope');
/** Montserrat. */
export const Montserrat = loader('Montserrat');
/** Nunito. */
export const Nunito = loader('Nunito');
/** Fraunces. */
export const Fraunces = loader('Fraunces');
/** Space Grotesk. */
export const Space_Grotesk = loader('Space Grotesk');
/** Oswald. */
export const Oswald = loader('Oswald');
/** Outfit. */
export const Outfit = loader('Outfit');
/** Gloock, Sky material's display font. */
export const Gloock = loader('Gloock');
/** Onest, Sky material's interface font. */
export const Onest = loader('Onest');
/** Vazirmatn, Sky material's Persian font. */
export const Vazirmatn = loader('Vazirmatn');
/** IM Fell English, the journey map's lettering (#736). */
export const IM_Fell_English = loader('IM Fell English');
/** IM Fell English SC, its small capitals (#736). */
export const IM_Fell_English_SC = loader('IM Fell English SC');
