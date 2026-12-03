// The palette's check (#566): whether a brand's text colour reads on its background colour, by WCAG 2's contrast
// ratio, and when it doesn't, the nearest colour that would. A palette's text and background neutrals are its darkest
// and its lightest colours: the ratio between them is the best any text on any background of the palette can reach,
// and it is the same whichever of the two is the text (dark on light, or light on dark). Body text needs 4.5:1
// (WCAG 2.2 AA, 1.4.3). A failing pair is never hidden: the book, the editor and the glance card say so calmly,
// with the suggestion. Pure.
import { HEX_COLOUR } from './blocks';

/** WCAG AA's least contrast for body text (1.4.3). */
export const AA_TEXT_CONTRAST = 4.5;

/** One colour of a palette: its name and `#RRGGBB`. */
export interface PaletteColour {
  readonly name: string;
  readonly hex: string;
}

/** `#RRGGBB` as its red, green and blue, 0–255; null for anything else. */
export function hexToRgb(hex: string): [number, number, number] | null {
  if (!HEX_COLOUR.test(hex)) return null;
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** Red, green and blue, each 0–255 (rounded and clamped), as upper-case `#RRGGBB`. */
export function rgbToHex([r, g, b]: readonly [number, number, number]): string {
  const part = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

/** One sRGB channel, 0–255, as linear light (WCAG 2's formula). */
function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** A colour's relative luminance, 0 (black) to 1 (white), by WCAG 2's definition; null for one that isn't #RRGGBB. */
export function relativeLuminance(hex: string): number | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map(linear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast ratio of two luminances, 1 to 21, the lighter over the darker. */
function ratioOf(a: number, b: number): number {
  const [light, dark] = a >= b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

/** The contrast ratio of two `#RRGGBB` colours, 1 to 21; null when either isn't one. */
export function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return la === null || lb === null ? null : ratioOf(la, lb);
}

/**
 * A ratio as people read it, `4.4:1`: cut, never rounded up, to one decimal, so a pair that fails never shows the
 * ratio it misses (4.47 is `4.4:1`, not `4.5:1`).
 */
export function formatRatio(ratio: number): string {
  return `${(Math.floor(ratio * 10) / 10).toFixed(1)}:1`;
}

/** Mixes `rgb` toward `toward` (black or white) by `t`, 0 (unchanged) to 1 (all the way). */
function mix(rgb: readonly [number, number, number], toward: number, t: number): [number, number, number] {
  return rgb.map((c) => c + (toward - c) * t) as [number, number, number];
}

/**
 * The least change of `move` toward black (`toward` 0) or white (255) that reaches `target` against `fixed`, as
 * `#RRGGBB`; null when even black or white doesn't. A binary search on the mix, checked again on the rounded colour.
 */
function nearestPassing(move: string, fixed: string, toward: 0 | 255, target: number): string | null {
  const rgb = hexToRgb(move);
  const other = relativeLuminance(fixed);
  if (!rgb || other === null) return null;
  const passes = (hex: string) => (contrastRatio(hex, fixed) ?? 0) >= target;
  const end = rgbToHex(mix(rgb, toward, 1));
  if (!passes(end)) return null;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    if (passes(rgbToHex(mix(rgb, toward, mid)))) hi = mid;
    else lo = mid;
  }
  // Rounding to whole channels may land just short: step on until the colour itself passes.
  for (let t = hi; t <= 1; t = Math.min(1, t + 1 / 512)) {
    const hex = rgbToHex(mix(rgb, toward, t));
    if (passes(hex)) return hex;
    if (t === 1) break;
  }
  return end;
}

/** What to change so that a palette's text reads on its background: one of the two colours, and the ratio it gives. */
export interface ContrastSuggestion {
  /** Which colour to change: the text colour (made darker or lighter) or the background. */
  readonly change: 'text' | 'background';
  /** Which way it goes. */
  readonly direction: 'darker' | 'lighter';
  /** The colour as it is. */
  readonly from: PaletteColour;
  /** The nearest colour that reaches 4.5:1, `#RRGGBB`. */
  readonly hex: string;
  /** The ratio it gives, at least 4.5. */
  readonly ratio: number;
}

/** A palette's check: its text and background neutrals, their ratio, whether it passes and, if not, a suggestion. */
export interface PaletteCheck {
  /** The text neutral: the palette's darkest colour (on a light background) or its lightest (on a dark one). */
  readonly text: PaletteColour;
  /** The background neutral: the other end of the palette. */
  readonly background: PaletteColour;
  /** Their contrast ratio, 1 to 21. */
  readonly ratio: number;
  /** Whether it reaches WCAG AA's 4.5:1 for body text. */
  readonly passes: boolean;
  /** The nearest fix when it doesn't; null when it passes. */
  readonly suggestion: ContrastSuggestion | null;
}

/**
 * Checks a palette (a swatches block's colours): its darkest and lightest colours as the text and background
 * neutrals, by luminance (a tie keeps the earlier colour). With a light background (the usual case), the text is the
 * darkest; when even the lightest colour is dark (luminance under 0.18, a dark theme), the lightest is the text on the
 * darkest. Null for fewer than two readable colours. A failing pair gets the nearest fix: the text colour taken toward
 * black (or white, on a dark background) as little as reaches 4.5:1, else the background taken the other way.
 */
export function checkPalette(colours: readonly PaletteColour[]): PaletteCheck | null {
  const readable = colours.flatMap((colour) => {
    const luminance = relativeLuminance(colour.hex);
    return luminance === null ? [] : [{ colour, luminance }];
  });
  const [first, second] = readable;
  if (!first || !second) return null;
  let darkest = first;
  let lightest = first;
  for (const entry of readable.slice(1)) {
    if (entry.luminance < darkest.luminance) darkest = entry;
    if (entry.luminance > lightest.luminance) lightest = entry;
  }
  // The same colour at both ends (every colour alike): the second one stands for the background.
  if (darkest === lightest) lightest = second;
  const darkTheme = lightest.luminance < DARK_THEME_LUMINANCE;
  const text = darkTheme ? lightest.colour : darkest.colour;
  const background = darkTheme ? darkest.colour : lightest.colour;
  const ratio = ratioOf(darkest.luminance, lightest.luminance);
  const passes = ratio >= AA_TEXT_CONTRAST;
  return { text, background, ratio, passes, suggestion: passes ? null : suggestFix(text, background, darkTheme) };
}

/** Under this luminance even a palette's lightest colour is dark: its text is light on a dark background. */
const DARK_THEME_LUMINANCE = 0.18;

/** The nearest fix for a pair under 4.5:1: the text first, toward black (or white on a dark theme), else the background. */
function suggestFix(text: PaletteColour, background: PaletteColour, darkTheme: boolean): ContrastSuggestion {
  const textToward = darkTheme ? 255 : 0;
  const backgroundToward = darkTheme ? 0 : 255;
  const fixedText = nearestPassing(text.hex, background.hex, textToward, AA_TEXT_CONTRAST);
  if (fixedText)
    return {
      change: 'text',
      direction: darkTheme ? 'lighter' : 'darker',
      from: text,
      hex: fixedText,
      ratio: contrastRatio(fixedText, background.hex) ?? 0,
    };
  // Black and white are 21:1 apart, so when the text can't get there the background always can: the text is then
  // darker than 0.18, which white clears.
  const fixedBackground =
    nearestPassing(background.hex, text.hex, backgroundToward, AA_TEXT_CONTRAST) ??
    (backgroundToward === 255 ? '#FFFFFF' : '#000000');
  return {
    change: 'background',
    direction: darkTheme ? 'darker' : 'lighter',
    from: background,
    hex: fixedBackground,
    ratio: contrastRatio(text.hex, fixedBackground) ?? 0,
  };
}

/** What the book, the editor and the glance card say about a palette's check, in calm words. */
export interface ContrastNote {
  /** A short title: whether the text reads. */
  readonly title: string;
  /** The pair, its ratio and what WCAG AA asks. */
  readonly text: string;
  /** The suggestion in words, for a pair that fails; null when it passes. */
  readonly suggestion: string | null;
}

/** A colour as the note names it: `Deep ink (#1F2937)`. */
const named = (colour: PaletteColour) => `${colour.name} (${colour.hex.toUpperCase()})`;

/** The words for a palette's check: a quiet line when it passes; when it fails, the pair, its ratio and the fix. */
export function contrastNote(check: PaletteCheck): ContrastNote {
  const pair = `${named(check.text)} on ${named(check.background)}`;
  if (check.passes)
    return {
      title: 'Text and background read well',
      text: `${pair}: ${formatRatio(check.ratio)}, above the 4.5:1 that WCAG AA asks for body text.`,
      suggestion: null,
    };
  const fix = check.suggestion;
  return {
    title: 'Contrast to check',
    text: `${pair} is ${formatRatio(check.ratio)}. Body text reads best at 4.5:1 or more (WCAG AA).`,
    suggestion: fix ? `A ${fix.direction} ${fix.from.name}, ${fix.hex}, gives ${formatRatio(fix.ratio)}.` : null,
  };
}
