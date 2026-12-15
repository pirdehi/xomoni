// Xomoni's own brand book, as the console shows it at `/product/brand-book` (#599): the visual identity decided so
// far, as plain data. The logo's files are written by `apps/extension/scripts/make-icons.mjs` from one drawing
// (ADR-0054), and `tooling/brand.test.mjs` pins the colours here to that drawing. The page grows as each part of the
// identity is decided: a part not written yet is named in `UPCOMING_PARTS`, never left out silently.
import { CONSOLE_PATHS } from './routes';

/** The ground a logo is shown on. */
export type Ground = 'light' | 'dark';

/** The grounds, in the order the page offers them. */
export const GROUNDS: readonly Ground[] = ['light', 'dark'];

/** Each ground's name, as the page's switch says it. */
export const GROUND_LABELS: Readonly<Record<Ground, string>> = { light: 'Light ground', dark: 'Dark ground' };

/** Each ground's colour: white, and the logo's ink. */
export const GROUND_COLOURS: Readonly<Record<Ground, string>> = { light: '#FFFFFF', dark: '#121514' };

/** The ground `?ground=` asks for: exactly `dark`; anything else, or nothing, is the light ground. */
export function parseGround(raw: string | null | undefined): Ground {
  return raw === 'dark' ? 'dark' : 'light';
}

/** The brand book's address on a ground: the light ground is the page itself, the dark one adds `?ground=dark`. */
export function brandBookPath(ground: Ground): string {
  return ground === 'dark' ? `${CONSOLE_PATHS.brandBook}?ground=dark` : CONSOLE_PATHS.brandBook;
}

/** Where xomoni.com serves the logo's SVG files: `apps/web/public/brand-kit`, written by `make-icons.mjs`. */
export const BRAND_KIT_PATH = '/brand-kit';

/** The whole pack of logo files, as SVG, PNG and PDF, in the public repository. */
export const LOGO_PACK_URL = 'https://github.com/pirdehi/xomoni/tree/main/docs/brand/logo';

/** One version of the logo: a file to show and to download. */
export interface LogoVersion {
  /** The file's name in {@link BRAND_KIT_PATH}, such as `xomoni-mark-colour.svg`. */
  readonly file: string;
  /** What it is, such as "Mark, colour": its caption, and its image's name. */
  readonly label: string;
  /** When to use this version. */
  readonly use: string;
  /** The image's width over its height, so the page keeps its place before it loads. */
  readonly aspect: number;
}

/** The mark's width over its height. */
export const MARK_ASPECT = 0.73;

/** The logotype's width over its height. */
export const LOGOTYPE_ASPECT = 3.5;

/** The mark in colour: the file the small sizes are shown with. */
export const MARK_FILE = 'xomoni-mark-colour.svg';

/** The logo's versions for each ground, the coloured ones first. */
export const LOGO_VERSIONS: Readonly<Record<Ground, readonly LogoVersion[]>> = {
  light: [
    {
      file: MARK_FILE,
      label: 'Mark, colour',
      use: 'The figure alone: icons, avatars, and wherever the name is already written nearby.',
      aspect: MARK_ASPECT,
    },
    {
      file: 'xomoni-logotype-colour.svg',
      label: 'Logotype, colour',
      use: 'The first choice on white and light grounds.',
      aspect: LOGOTYPE_ASPECT,
    },
    {
      file: 'xomoni-mark-black.svg',
      label: 'Mark, black',
      use: 'One colour, where colour can’t be printed.',
      aspect: MARK_ASPECT,
    },
    {
      file: 'xomoni-logotype-black.svg',
      label: 'Logotype, black',
      use: 'One colour, where colour can’t be printed.',
      aspect: LOGOTYPE_ASPECT,
    },
  ],
  dark: [
    {
      file: MARK_FILE,
      label: 'Mark, colour',
      use: 'The same file as on a light ground: the four colours hold on black.',
      aspect: MARK_ASPECT,
    },
    {
      file: 'xomoni-logotype-colour-on-dark.svg',
      label: 'Logotype, colour on dark',
      use: 'The first choice on black and dark grounds: the letters are white.',
      aspect: LOGOTYPE_ASPECT,
    },
    {
      file: 'xomoni-mark-white.svg',
      label: 'Mark, white',
      use: 'One colour, where colour can’t be printed.',
      aspect: MARK_ASPECT,
    },
    {
      file: 'xomoni-logotype-white.svg',
      label: 'Logotype, white',
      use: 'One colour, where colour can’t be printed.',
      aspect: LOGOTYPE_ASPECT,
    },
  ],
};

/** Every logo file the page shows, each once: what `make-icons.mjs` must write into {@link BRAND_KIT_PATH}. */
export const LOGO_FILES: readonly string[] = [
  ...new Set(GROUNDS.flatMap((ground) => LOGO_VERSIONS[ground].map((version) => version.file))),
];

/** A logo file's address on xomoni.com. */
export function logoSrc(file: string): string {
  return `${BRAND_KIT_PATH}/${file}`;
}

/** The sizes, in pixels, the mark is shown at to prove it holds when small; 16 is the browser's toolbar. */
export const MARK_SIZES: readonly number[] = [128, 48, 32, 16];

/** One colour of the identity. */
export interface BrandColour {
  /** Its name, such as "Red". */
  readonly name: string;
  /** Its value as `#RRGGBB`, in capitals. */
  readonly hex: string;
  /** Where it is used. */
  readonly role: string;
}

/** The logo's colours (ADR-0054): one per arm, the head in red, and the letters' ink. */
export const LOGO_COLOURS: readonly BrandColour[] = [
  { name: 'Red', hex: '#F04438', role: 'The upper left arm, and the head.' },
  { name: 'Yellow', hex: '#FDB022', role: 'The upper right arm.' },
  { name: 'Green', hex: '#12B76A', role: 'The lower left arm.' },
  { name: 'Blue', hex: '#2E90FA', role: 'The lower right arm.' },
  { name: 'Ink', hex: '#121514', role: 'The letters on light grounds, and the dark ground itself.' },
];

/**
 * The interface's colours on xomoni.com, Sky material (ADR-0064, `@xomoni/sky-material`); the extension keeps its
 * earlier look. `brand-book.test.ts` pins them to that package.
 */
export const INTERFACE_COLOURS: readonly BrandColour[] = [
  { name: 'Night', hex: '#161B3D', role: 'The primary action, tooltips, and the dark ground.' },
  { name: 'Mist', hex: '#F3F5F8', role: 'The page.' },
  { name: 'Paper', hex: '#FFFFFF', role: 'Cards, fields and menus.' },
  { name: 'Text ink', hex: '#121514', role: 'Text, in the logo’s ink.' },
  { name: 'Soft ink', hex: '#4A5260', role: 'Second text: notes, captions and labels’ hints.' },
  { name: 'Link', hex: '#1D5FC0', role: 'Links, underlined.' },
  {
    name: 'Sun',
    hex: '#FDB022',
    role: 'The half-sun on the one main action, the focus ring’s outside, and “you are here”.',
  },
  { name: 'Danger', hex: '#B42318', role: 'Delete and remove, under white text.' },
  { name: 'Morning', hex: '#CFE2FB', role: 'The brand book, and information.' },
  { name: 'Noon', hex: '#FFE6A8', role: 'Planning, the coach, and warnings.' },
  { name: 'Dusk', hex: '#F9D3CB', role: 'The footprint, and errors.' },
  { name: 'Meadow', hex: '#CDEDD9', role: 'Success, and saved.' },
];

/** A `#RRGGBB` colour's red, green and blue, each 0 to 255; null for anything else. */
export function rgbOf(hex: string): readonly [number, number, number] | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return null;
  return [parseInt(match[1] ?? '', 16), parseInt(match[2] ?? '', 16), parseInt(match[3] ?? '', 16)];
}

/** A `#RRGGBB` colour as CSS writes it, `rgb(240, 68, 56)`; an empty string for anything else. */
export function rgbText(hex: string): string {
  const rgb = rgbOf(hex);
  return rgb ? `rgb(${rgb.join(', ')})` : '';
}

/** A colour's relative luminance, as WCAG 2 defines it: 0 for black, 1 for white. */
function luminance(rgb: readonly [number, number, number]): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The contrast between two `#RRGGBB` colours as WCAG 2 measures it, from 1 (the same) to 21 (black on white), in
 * either order; null when one isn't a colour.
 */
export function contrastRatio(a: string, b: string): number | null {
  const first = rgbOf(a);
  const second = rgbOf(b);
  if (!first || !second) return null;
  const [light, dark] = [luminance(first), luminance(second)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The contrast WCAG AA asks of body text. */
export const TEXT_CONTRAST = 4.5;

/** The contrast WCAG AA asks of large text and of shapes that carry meaning. */
export const SHAPE_CONTRAST = 3;

/**
 * How a colour reads on a ground, in words: its ratio to one decimal, rounded down so it never claims a pass it
 * misses, and what that carries: body text from 4.5:1, only large text and shapes from 3:1, and below that neither.
 * Such as "3.7:1, large text and shapes only".
 */
export function contrastNote(colour: string, ground: string): string {
  const ratio = contrastRatio(colour, ground);
  if (ratio === null) return '';
  const shown = (Math.floor(ratio * 10) / 10).toFixed(1);
  const carries =
    ratio >= TEXT_CONTRAST
      ? 'carries text'
      : ratio >= SHAPE_CONTRAST
        ? 'large text and shapes only'
        : 'too close for text or shapes';
  return `${shown}:1, ${carries}`;
}

/** A typeface of the identity, by the name the page's fonts are keyed with. */
export type TypefaceId = 'outfit' | 'gloock' | 'onest' | 'vazirmatn';

/** One typeface in use today. */
export interface Typeface {
  readonly id: TypefaceId;
  /** Its name, such as "Outfit". */
  readonly name: string;
  /** Where Xomoni uses it. */
  readonly use: string;
  /** The weight its line is drawn at: 500 for a medium, 400 for a regular. */
  readonly weight: number;
  /** A line drawn in it. */
  readonly sample: string;
  /** The language of its line, when it isn't English: `fa` is Persian, written right to left. */
  readonly lang?: 'fa';
  /** Its license, in a few words. */
  readonly license: string;
}

/**
 * The typefaces in use today, the logotype's first, then Sky material's three (ADR-0064). xomoni.com serves each
 * itself; no browser asks a font service.
 */
export const TYPEFACES: readonly Typeface[] = [
  {
    id: 'outfit',
    name: 'Outfit Medium',
    weight: 500,
    use: 'The logotype’s letters, omoni, drawn as outlines so no file needs the font.',
    sample: 'Xomoni, your brand management system',
    license: 'SIL Open Font License 1.1',
  },
  {
    id: 'gloock',
    name: 'Gloock',
    weight: 400,
    use: 'Display words of 32 px and up: the home page’s question and the big titles.',
    sample: 'Who am I?',
    license: 'SIL Open Font License 1.1',
  },
  {
    id: 'onest',
    name: 'Onest',
    weight: 400,
    use: 'Everything else on the website: text, headings at 600, labels and buttons.',
    sample: 'Your personal brand, designed with you',
    license: 'SIL Open Font License 1.1',
  },
  {
    id: 'vazirmatn',
    name: 'Vazirmatn',
    weight: 400,
    use: 'Persian text.',
    sample: 'من کیستم؟ برندت، در نور خودش.',
    lang: 'fa',
    license: 'SIL Open Font License 1.1',
  },
];

/** The rules for using the logo (ADR-0054, `docs/brand/README.md`). */
export const LOGO_RULES: readonly string[] = [
  'Keep the figure’s lean and its proportions. Don’t stretch it, rotate it or redraw it.',
  'Leave clear space around the logo of at least the head’s width.',
  'On a dark ground, use the logotype with white letters. The mark’s four colours stay as they are.',
  'Where colour can’t be printed, use the black version on light grounds and the white one on dark grounds.',
  'The mark holds down to 16 pixels, the size of a browser’s toolbar icon. Don’t use it smaller.',
  'Never set the mark in one flat colour on a dark square or disc next to X’s name: it must never read as X Corp’s mark.',
  'In a title or a page’s main heading, write the name as the logotype: the mark stands for the X, then omoni, on the line’s baseline, its mark never under 16 pixels. Never slant or underline it. Keep Xomoni in words in running text, labels, buttons, the small titles of cards, steps and dialogs, legal pages, and beside X’s name.',
  'Don’t edit a logo file by hand. Every file is written by a script from one drawing.',
];

/** Questions the identity leaves open today, for the founder to decide. */
export const OPEN_DECISIONS: readonly string[] = [
  'Whether and when the extension takes Sky material: it keeps its earlier look for now.',
  'The smallest size of the logotype, and its clear space in numbers.',
];

/** A part of the brand book that isn't written yet. */
export interface UpcomingPart {
  readonly title: string;
  /** What will go here. */
  readonly note: string;
}

/** The parts to come, in the order they are likely to be written. */
export const UPCOMING_PARTS: readonly UpcomingPart[] = [
  { title: 'Voice and tone', note: 'How Xomoni speaks, in English and in Persian: the words it uses and avoids.' },
  {
    title: 'Imagery and illustration',
    note: 'The sky, the door and the traveller of the home page, and how a new scene is drawn.',
  },
  { title: 'Layout and spacing', note: 'The grid, the spacing steps and the corner radii.' },
  { title: 'Templates', note: 'Social posts, the stores’ pictures, slides and emails.' },
  { title: 'Motion', note: 'How things move, and how they rest when motion is reduced.' },
];

/** The page's sections, in order, each with the anchor its heading carries. */
export const BOOK_SECTIONS = [
  { id: 'logo', title: 'Logo' },
  { id: 'colours', title: 'Colours' },
  { id: 'typography', title: 'Typography' },
  { id: 'rules', title: 'Rules' },
  { id: 'to-decide', title: 'To decide' },
  { id: 'not-written-yet', title: 'Not written yet' },
] as const;
