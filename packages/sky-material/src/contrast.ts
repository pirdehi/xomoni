// Sky material's text pairs and their contrast (ADR-0064): every pair of a text colour and the ground the spec sets it
// on, so a test can compute each one's WCAG 2 ratio rather than trust a number written beside it.
import { SKY_DANGER, SKY_DARK, SKY_GROUND, SKY_HOURS, SKY_NIGHT, SKY_SUN, SKY_TEXT, type SkyHourName } from './tokens';

/** One documented pair: what it is, the text's colour and the ground's, both `#rrggbb`. */
export interface SkyTextPair {
  /** Where the pair is used, in words: `ink on mist`. */
  readonly name: string;
  /** The text's colour. */
  readonly text: string;
  /** The colour behind it. */
  readonly ground: string;
}

/** The smallest ratio WCAG 2's AA asks of body text, the bar every pair below clears. */
export const WCAG_AA_TEXT = 4.5;

/**
 * The relative luminance of a `#rrggbb` colour, from 0 (black) to 1 (white), as WCAG 2 defines it. Throws for any
 * other form, so a typo in a token can't pass as black.
 */
export function relativeLuminance(color: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`Not a #rrggbb colour: ${color}`);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG 2 contrast ratio of two `#rrggbb` colours, from 1 to 21, whichever is the lighter. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const hours = Object.entries(SKY_HOURS) as [SkyHourName, (typeof SKY_HOURS)[SkyHourName]][];

/**
 * Every text pair the spec documents, in light and dark. Disabled text (`inkFaint`) is left out: WCAG exempts it, and
 * it is never the colour of something a person must read.
 */
export const SKY_TEXT_PAIRS: readonly SkyTextPair[] = [
  { name: 'ink on mist', text: SKY_TEXT.ink, ground: SKY_GROUND.mist },
  { name: 'ink on paper', text: SKY_TEXT.ink, ground: SKY_GROUND.paper },
  { name: 'ink-soft on mist', text: SKY_TEXT.inkSoft, ground: SKY_GROUND.mist },
  { name: 'ink-soft on paper', text: SKY_TEXT.inkSoft, ground: SKY_GROUND.paper },
  { name: 'link on mist', text: SKY_TEXT.link, ground: SKY_GROUND.mist },
  { name: 'link on paper', text: SKY_TEXT.link, ground: SKY_GROUND.paper },
  ...hours.map(([name, hour]) => ({ name, text: hour.deep, ground: hour.wash })),
  { name: 'mist on night', text: SKY_GROUND.mist, ground: SKY_NIGHT.base },
  { name: 'mist on night, hovered', text: SKY_GROUND.mist, ground: SKY_NIGHT.hover },
  { name: 'mist on night, pressed', text: SKY_GROUND.mist, ground: SKY_NIGHT.pressed },
  { name: 'white on danger', text: SKY_GROUND.paper, ground: SKY_DANGER },
  { name: 'night on the sun', text: SKY_NIGHT.base, ground: SKY_SUN },
  { name: 'dark: night on the mist primary', text: SKY_NIGHT.base, ground: SKY_GROUND.mist },
  ...(
    [
      ['ground', SKY_DARK.ground],
      ['surface', SKY_DARK.surface],
      ['surface 2', SKY_DARK.surface2],
    ] as const
  ).flatMap(([where, ground]) => [
    { name: `dark: text on ${where}`, text: SKY_DARK.text, ground },
    { name: `dark: text-soft on ${where}`, text: SKY_DARK.textSoft, ground },
  ]),
  ...hours.map(([name, hour]) => ({ name: `dark: ${name}`, text: hour.wash, ground: SKY_DARK.hours[name] })),
];
