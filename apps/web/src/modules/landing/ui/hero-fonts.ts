// The painted pages' fonts (#571; Sky material since #645, ADR-0064): the site's own, Gloock for the display words of
// 32 px and up (the hero's question, the sections' titles) and Onest for the rest, self-hosted by
// `shared/ui/sky-fonts.ts`. The painted modules read them as `--sky-font-display` and `--sky-font-ui` (`sky.css`).
// Fraunces and Inter, the hero's fonts before, are on Sky material's banned list.
import { SKY_FONT_CLASSES } from '@/shared/ui/sky-fonts';

/**
 * The classes that declare Sky material's fonts as CSS variables, for a painted page's root. The root layout already
 * puts them on `<html>`; a painted root carries them too, so a section rendered on its own (a test, a window over
 * another page) still has its words' fonts.
 */
export const HERO_FONT_CLASSES = SKY_FONT_CLASSES;
