// The brand book's fonts (#566): the curated list a person's typography block picks a heading font and a body font
// from. Fifteen families, every one under the SIL Open Font License 1.1, so Xomoni may serve them from its own domain
// (`ui/fonts.ts` loads them with `next/font`, self-hosted, so no request reaches a font service). Serif, sans and a few
// distinctive faces, chosen so that each of the twelve archetypes has at least two that suit it. The brand AI names a
// pair from this list (the private `book.visual` prompt), the editor offers only these, and the contract
// (`blocks.ts`) and the database (`brand_book_fonts()`) refuse any other name. Pure.

/** A font's kind, as the editor groups them. */
export type FontCategory = 'serif' | 'sans' | 'distinctive';

/** The kinds in the order the editor lists them, with their names. */
export const FONT_CATEGORIES: readonly { readonly key: FontCategory; readonly name: string }[] = [
  { key: 'serif', name: 'Serif' },
  { key: 'sans', name: 'Sans serif' },
  { key: 'distinctive', name: 'Distinctive' },
];

/** The archetypes' keys, as the archetype inventory and the brand AI's prompts name them. */
export type ArchetypeKey =
  | 'innocent'
  | 'explorer'
  | 'sage'
  | 'hero'
  | 'outlaw'
  | 'magician'
  | 'everyperson'
  | 'lover'
  | 'jester'
  | 'caregiver'
  | 'creator'
  | 'ruler';

/** One font of the list: its family name, kind, character in a line, and the archetypes it suits best. */
export interface BrandFont {
  /** The family's name, exactly as stored in a typography block and as Google Fonts names it. */
  readonly name: string;
  readonly category: FontCategory;
  /** Its character, in a line the editor and the specimen show. */
  readonly character: string;
  /** Whether it reads well in long text; a display face is for headings. */
  readonly forBody: boolean;
  /** The archetypes it suits best, as a starting point, never a rule. */
  readonly suits: readonly ArchetypeKey[];
}

/** The fifteen fonts, by kind; every one is OFL-licensed and served by Xomoni itself. */
export const BRAND_FONTS = [
  {
    name: 'Playfair Display',
    category: 'serif',
    character: 'A high-contrast display serif: elegant and assured. Best for headings.',
    forBody: false,
    suits: ['lover', 'ruler', 'magician'],
  },
  {
    name: 'EB Garamond',
    category: 'serif',
    character: 'A classic Garamond: literary, timeless and refined.',
    forBody: true,
    suits: ['sage', 'ruler', 'lover'],
  },
  {
    name: 'Lora',
    category: 'serif',
    character: 'A contemporary serif with calligraphic roots: warm and easy to read.',
    forBody: true,
    suits: ['caregiver', 'innocent', 'lover'],
  },
  {
    name: 'Merriweather',
    category: 'serif',
    character: 'A sturdy serif made for screens: dependable and plain-spoken.',
    forBody: true,
    suits: ['everyperson', 'sage', 'caregiver'],
  },
  {
    name: 'Source Serif 4',
    category: 'serif',
    character: 'An editorial serif: scholarly, precise and calm.',
    forBody: true,
    suits: ['sage', 'ruler', 'explorer'],
  },
  {
    name: 'Inter',
    category: 'sans',
    character: 'A neutral sans for screens: clear, modern and quietly competent.',
    forBody: true,
    suits: ['sage', 'ruler', 'everyperson'],
  },
  {
    name: 'Source Sans 3',
    category: 'sans',
    character: 'A humanist sans: open, friendly and very legible.',
    forBody: true,
    suits: ['everyperson', 'caregiver', 'innocent'],
  },
  {
    name: 'IBM Plex Sans',
    category: 'sans',
    character: 'An engineered grotesque: technical and trustworthy.',
    forBody: true,
    suits: ['sage', 'magician', 'ruler'],
  },
  {
    name: 'Work Sans',
    category: 'sans',
    character: 'A grotesque with a friendly face: practical and unpretentious.',
    forBody: true,
    suits: ['everyperson', 'explorer', 'jester'],
  },
  {
    name: 'Manrope',
    category: 'sans',
    character: 'A modern geometric sans: crisp and forward-looking.',
    forBody: true,
    suits: ['magician', 'creator', 'ruler'],
  },
  {
    name: 'Montserrat',
    category: 'sans',
    character: 'A bold geometric sans: confident and energetic.',
    forBody: true,
    suits: ['hero', 'explorer', 'outlaw'],
  },
  {
    name: 'Nunito',
    category: 'sans',
    character: 'A rounded sans: gentle, warm and approachable.',
    forBody: true,
    suits: ['innocent', 'caregiver', 'jester'],
  },
  {
    name: 'Fraunces',
    category: 'distinctive',
    character: 'A soft, characterful old-style serif: playful and crafted.',
    forBody: true,
    suits: ['creator', 'jester', 'innocent'],
  },
  {
    name: 'Space Grotesk',
    category: 'distinctive',
    character: 'A quirky geometric grotesque: inventive and a little rebellious.',
    forBody: true,
    suits: ['outlaw', 'magician', 'creator'],
  },
  {
    name: 'Oswald',
    category: 'distinctive',
    character: 'A condensed gothic: strong, urgent and bold. Best for headings.',
    forBody: false,
    suits: ['hero', 'outlaw', 'explorer'],
  },
] as const satisfies readonly BrandFont[];

/** A font's family name: one of the fifteen. */
export type BrandFontName = (typeof BRAND_FONTS)[number]['name'];

/** The fifteen family names, in the list's order. */
export const BRAND_FONT_NAMES: readonly [BrandFontName, ...BrandFontName[]] = BRAND_FONTS.map(
  (font) => font.name,
) as unknown as readonly [BrandFontName, ...BrandFontName[]];

/** Whether `value` is exactly one of the fifteen family names (case and spaces as listed). */
export function isBrandFontName(value: unknown): value is BrandFontName {
  return typeof value === 'string' && (BRAND_FONT_NAMES as readonly string[]).includes(value);
}

/** The font of `name`. */
export function brandFont(name: BrandFontName): BrandFont {
  return BRAND_FONTS.find((font) => font.name === name) as BrandFont;
}

/** The fonts of one kind, in the list's order. */
export function fontsOf(category: FontCategory): readonly BrandFont[] {
  return BRAND_FONTS.filter((font) => font.category === category);
}

/** What the editor's specimen and the book show in a font: its letters and figures. */
export const SPECIMEN_GLYPHS = 'Aa Bb Cc Gg Qq Rr 0123456789';

/** A sentence shown in a heading font. */
export const HEADING_SAMPLE = 'Clear ideas, well told';

/** A sentence shown in a body font. */
export const BODY_SAMPLE =
  'This is how your words read in longer text: in your posts, your site and your documents. Good body type stays out of the way.';
