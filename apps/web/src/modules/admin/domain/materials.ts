// Xomoni's design material, as the console's Sky material page shows it at `/product/sky-material` (#643): where the design system stands,
// the rules decided for it, what the home page is painted with today, the components approved so far and what is
// still open. Everything here is plain data, so a decision changes this file and never the page's layout. The design
// itself is drawn on the design canvas first, approved, then built: this page records each step once it is taken.
import { LOGO_COLOURS, type BrandColour, type TypefaceId } from './brand-book';
import { CONSOLE_PATHS } from './routes';

/** The day the founder decided the rules below and approved the Services menu. */
export const DECIDED_2026_12_11 = '2026-12-11';

/** The design canvas: a Claude artifact where each element is drawn and approved before it is built. */
export const DESIGN_CANVAS_URL = 'https://claude.ai/artifact/QXmwBmygSrkoSouS5ZrzPh';

/** Where the design system stands today, in one sentence the page leads with. */
export const DESIGN_STATUS =
  'The design system is being designed. Each element is drawn on the design canvas, approved, then built.';

/** A page of the design canvas, by the anchor the canvas gives it. */
export interface CanvasPage {
  /** The anchor in the canvas's address, such as `page-how`. */
  readonly anchor: string;
  /** What the page holds, as the link says it. */
  readonly title: string;
}

/** The canvas's pages the console links to, in the canvas's order. */
export const CANVAS_PAGES: readonly CanvasPage[] = [
  { anchor: 'page-how', title: 'How it works sketches' },
  { anchor: 'page-services', title: 'Services dropdown' },
  { anchor: 'page-foundations', title: 'Design system directions' },
  { anchor: 'page-library', title: 'Sky material library' },
];

/** A page of the design canvas's address: the canvas with the page's anchor. */
export function canvasPageUrl(anchor: string): string {
  return `${DESIGN_CANVAS_URL}#${encodeURIComponent(anchor)}`;
}

/** A link to where a decision was made or recorded: an issue, a pull request or an ADR. */
export interface DecisionRef {
  /** What the link says, such as `#640` or `ADR-0064`. */
  readonly label: string;
  /** Its address on GitHub. */
  readonly href: string;
}

const REPO = 'https://github.com/pirdehi/xomoni';

/** An issue's link, labelled with its number. */
export function issueRef(number: number): DecisionRef {
  return { label: `Issue #${number}`, href: `${REPO}/issues/${number}` };
}

/** A pull request's link, labelled with its number. */
export function pullRef(number: number): DecisionRef {
  return { label: `PR #${number}`, href: `${REPO}/pull/${number}` };
}

/** An ADR's link, by its four-digit number and its file's name in `docs/adr`. */
export function adrRef(number: string, file: string): DecisionRef {
  return { label: `ADR-${number}`, href: `${REPO}/blob/main/docs/adr/${number}-${file}.md` };
}

/**
 * The fonts every AI-made site reaches for, and so are banned: the names {@link isBannedFont} checks a font against,
 * and the fonts the banned defaults name.
 */
export const BANNED_FONTS: readonly string[] = [
  'Inter',
  'Geist',
  'Roboto',
  'Space Grotesk',
  'Fraunces',
  'Instrument Serif',
];

/** Whether a font is on the banned list, by its family's name, case and spacing aside. */
export function isBannedFont(name: string): boolean {
  const key = name.trim().replace(/\s+/g, ' ').toLowerCase();
  return BANNED_FONTS.some((font) => font.toLowerCase() === key);
}

/** The AI default look, part by part: none of it may be Xomoni's (decided 2026-12-11). */
export const BANNED_DEFAULTS: readonly string[] = [
  'Purple or indigo gradients',
  'Inter, Geist, Roboto or Space Grotesk',
  'Fraunces or Instrument Serif',
  'The same rounded-xl or 2xl corners on everything',
  'shadow-lg',
  'Glassy, blurred bars',
  'A centred hero over three icon cards',
  'Lucide icons',
  'The sparkle for AI',
  'Fade-in on scroll',
  'Cream with terracotta',
  'All-caps, tracked labels',
  '01, 02, 03 numbering',
  'Pill buttons on everything',
];

/** A rule the design system must keep. */
export interface DesignRule {
  /** Its anchor on the page, such as `rule-free-fonts`. */
  readonly id: string;
  readonly title: string;
  /** The rule, in a sentence or two. */
  readonly text: string;
  /** The day it was decided, as `YYYY-MM-DD`. */
  readonly decided: string;
  /** A list the rule names, with its heading, such as the banned defaults. */
  readonly list?: { readonly title: string; readonly items: readonly string[] };
  /** Colours the rule names, shown as swatches. */
  readonly colours?: readonly BrandColour[];
  /** A console page the rule points to, such as the brand book for the logo. */
  readonly page?: { readonly label: string; readonly href: string };
  /** Where it was decided or recorded. */
  readonly refs?: readonly DecisionRef[];
}

/** The rules decided so far, in the order the page lists them. */
export const DESIGN_RULES: readonly DesignRule[] = [
  {
    id: 'rule-direction',
    title: 'Direction chosen: Time of day',
    text: 'Matte painted colour with paper grain, no glass and no blur. Squircle corners on large surfaces, near-square (4 px) controls.',
    decided: DECIDED_2026_12_11,
  },
  {
    id: 'rule-painting-stays',
    title: 'The painting stays, the material changes',
    text: 'The home page’s painting never changes: the sky, the door, the stairs, the traveller, the light. Only the material changes: type, icons, buttons, fields, menus, cards.',
    decided: DECIDED_2026_12_11,
  },
  {
    id: 'rule-not-ai-default',
    title: 'Not the AI default look',
    text: 'No stock radius, structure, fonts or libraries. Xomoni must not look like what an AI makes by default.',
    decided: DECIDED_2026_12_11,
    list: { title: 'Banned defaults', items: BANNED_DEFAULTS },
  },
  {
    id: 'rule-free-fonts',
    title: 'Free, public fonts',
    text: 'Every font must be free and public, under an open licence, such as the SIL Open Font License on Google Fonts.',
    decided: DECIDED_2026_12_11,
  },
  {
    id: 'rule-light-by-default',
    title: 'Light by default',
    text: 'The site is light for everyone signed out. Only a signed-in person chooses Light, Dark or System, in Account → Appearance. There is no theme control in the header or the footer.',
    decided: DECIDED_2026_12_11,
    refs: [issueRef(640), pullRef(641), adrRef('0065', 'the-website-opens-light-the-person-chooses')],
  },
  {
    id: 'rule-one-by-one',
    title: 'Each element designed for Xomoni',
    text: 'Every element, such as a button, a field, the navbar or the sidebar, is designed one by one for Xomoni only: first on the canvas, then approved, then in code.',
    decided: DECIDED_2026_12_11,
  },
  {
    id: 'rule-logo-colours',
    title: 'Colours from the logo',
    text: 'The colours come from the logo’s four arms, with its ink.',
    decided: DECIDED_2026_12_11,
    colours: LOGO_COLOURS,
    page: { label: 'The logo in the brand book', href: CONSOLE_PATHS.brandBook },
  },
];

/** One colour the site is painted with today. */
export interface MaterialColour {
  /** Its name, such as "Call to action". */
  readonly name: string;
  /** Its values as the page writes them, such as `#c24a1c` and `hover #a83e15`. */
  readonly values: readonly string[];
  /** The CSS the swatch is painted with: the colour, or the gradient. */
  readonly paint: string;
  /** Where it is used. */
  readonly role: string;
}

/**
 * The home page's colours today (`shared/ui/site-chrome.tsx`, `shared/ui/painted-theme.tsx` and the landing's
 * styles), to be replaced by the design system; `materials.test.ts` pins them to those files.
 */
export const MATERIAL_COLOURS: readonly MaterialColour[] = [
  { name: 'Ink', values: ['#10302a'], paint: '#10302a', role: 'Headings and text on the painting.' },
  { name: 'Ink, soft', values: ['#1f3f39'], paint: '#1f3f39', role: 'Secondary text on the painting.' },
  {
    name: 'Cream',
    values: ['#fff8ee'],
    paint: '#fff8ee',
    role: 'The call to action’s text, and the light glass of cards and menus.',
  },
  {
    name: 'Call to action',
    values: ['#c24a1c', 'hover #a83e15'],
    paint: '#c24a1c',
    role: 'The main button on the home page and the sign-in.',
  },
  {
    name: 'Sky',
    values: ['#bcd4f6', '#77a2ea'],
    paint: 'linear-gradient(to right, #bcd4f6, #77a2ea)',
    role: 'The hero’s sky, and How it works.',
  },
  {
    name: 'Night',
    values: ['rgba(20, 26, 58)'],
    paint: 'rgb(20, 26, 58)',
    role: 'The header’s smoked glass and the shadows, at part opacity.',
  },
  {
    name: 'Gold medallion',
    values: ['#fff7e2', '#f2cf8c', 'line #edd29a'],
    paint: 'radial-gradient(circle at 40% 35%, #fff7e2, #f2cf8c)',
    role: 'The medallion behind each icon in the Services menu.',
  },
];

/** One font the site uses today. */
export interface MaterialFont {
  /** The brand book's key for it, so the page draws it in itself. */
  readonly id: Extract<TypefaceId, 'gloock' | 'onest' | 'vazirmatn'>;
  readonly name: string;
  /** Where it is used. */
  readonly use: string;
}

/**
 * The fonts in use today: {@link SKY_TYPE}'s, self-hosted since #645 (ADR-0064), in place of
 * {@link REPLACED_FONTS}. None is on the banned list.
 */
export const MATERIAL_FONTS: readonly MaterialFont[] = [
  {
    id: 'gloock',
    name: 'Gloock',
    use: 'Display text, 32 px and up: the home page’s questions and titles, the console’s numbers.',
  },
  { id: 'onest', name: 'Onest', use: 'Everything else: the interface and the words beside the questions.' },
  { id: 'vazirmatn', name: 'Vazirmatn', use: 'Persian.' },
];

/** The banned fonts the site used until #645, which {@link MATERIAL_FONTS} replaced. */
export const REPLACED_FONTS: readonly string[] = ['Fraunces', 'Inter', 'Geist'];

/** How far an approved component has come. */
export type ComponentState = 'built' | 'chosen';

/** Each state's label, as its badge says it. */
export const COMPONENT_STATE_LABELS: Readonly<Record<ComponentState, string>> = {
  built: 'Approved and built',
  chosen: 'Sketch chosen',
};

/** A component the founder approved. */
export interface ApprovedComponent {
  /** Its anchor on the page. */
  readonly id: string;
  readonly name: string;
  readonly state: ComponentState;
  /** The day it was approved or merged, as `YYYY-MM-DD`. */
  readonly decided: string;
  /** What was approved, point by point. */
  readonly points: readonly string[];
  /** Its page on the design canvas, if it has one. */
  readonly canvas?: string;
  readonly refs?: readonly DecisionRef[];
}

/** The components approved so far. */
export const APPROVED_COMPONENTS: readonly ApprovedComponent[] = [
  {
    id: 'component-services-menu',
    name: 'Services menu',
    state: 'built',
    decided: DECIDED_2026_12_11,
    points: [
      'A panel 260 px wide.',
      'Each row is only a gold medallion icon and the name: Brand book, Footprint, Planning.',
      'No descriptions, no status chips, no “All services”.',
    ],
    canvas: 'page-services',
    refs: [pullRef(639)],
  },
  {
    id: 'component-how-it-works',
    name: 'How it works',
    state: 'chosen',
    decided: DECIDED_2026_12_11,
    points: [
      'Sketch D, “Trail”, is chosen: the cards climb a trail to the light.',
      'The phone version awaits approval.',
    ],
    canvas: 'page-how',
  },
];

/** A question the design system leaves open. */
export interface OpenQuestion {
  readonly title: string;
  /** What is weighed, if anything. */
  readonly note?: string;
  /** Its page on the design canvas, if it has one. */
  readonly canvas?: string;
}

/** What is still to decide, roughly in the order it will be. */
export const TO_DECIDE: readonly OpenQuestion[] = [
  {
    title: 'The framework path',
    note: 'React Aria Components with Xomoni’s tokens, or Fluent’s theme mapped to them.',
  },
  { title: 'The design system’s name' },
];

/** One colour of the sky material: a ground, a text colour, an hour's wash with its deep tone, or an accent. */
export interface SkyToken {
  /** Its name, such as "Morning". */
  readonly name: string;
  /** Its value as `#RRGGBB`, in capitals: for an hour, its wash. */
  readonly hex: string;
  /** An hour's deep tone, its text and icons on the wash, as `#RRGGBB`. */
  readonly deep?: string;
  /** Where it is used. */
  readonly role: string;
}

/** A group of the sky material's colours, with its heading. */
export interface SkyTokenGroup {
  readonly title: string;
  readonly tokens: readonly SkyToken[];
}

/**
 * The sky material's colours (the design system of the Time of day direction, 2026-12-11), being drawn on the canvas.
 * Each hour is a wash with its deep tone; `materials.test.ts` checks every pair for WCAG AA's 4.5:1.
 */
export const SKY_COLOURS: readonly SkyTokenGroup[] = [
  {
    title: 'Grounds',
    tokens: [
      { name: 'Mist', hex: '#F3F5F8', role: 'The page.' },
      { name: 'Paper', hex: '#FFFFFF', role: 'Cards, fields and menus.' },
    ],
  },
  {
    title: 'Text',
    tokens: [
      { name: 'Ink', hex: '#121514', role: 'Text.' },
      { name: 'Ink, soft', hex: '#4A5260', role: 'Secondary text.' },
    ],
  },
  {
    title: 'Hours',
    tokens: [
      { name: 'Morning', hex: '#CFE2FB', deep: '#1D3F78', role: 'Brand book, and information.' },
      { name: 'Noon', hex: '#FFE6A8', deep: '#6B4300', role: 'Planning, warnings and the coach.' },
      { name: 'Dusk', hex: '#F9D3CB', deep: '#7A2318', role: 'Footprint, and errors.' },
      { name: 'Meadow', hex: '#CDEDD9', deep: '#0B5C36', role: 'Success.' },
    ],
  },
  {
    title: 'Night, sun and danger',
    tokens: [
      { name: 'Night', hex: '#161B3D', role: 'The primary action, tooltips and the dark ground.' },
      {
        name: 'Sun',
        hex: '#FDB022',
        role: 'The half sun on the one main action, the focus ring, and “you are here”.',
      },
      { name: 'Danger', hex: '#B42318', role: 'Danger.' },
    ],
  },
];

/** A typeface of the sky material. */
export interface SkyTypeface {
  readonly name: string;
  /** Where it is used. */
  readonly use: string;
  /** Its licence. */
  readonly license: string;
}

/** The sky material's typefaces, which replace today's: all free and public, under the SIL Open Font License. */
export const SKY_TYPE: readonly SkyTypeface[] = [
  { name: 'Gloock', use: 'Display text, 32 px and up only.', license: 'SIL Open Font License 1.1' },
  { name: 'Onest', use: 'Everything else.', license: 'SIL Open Font License 1.1' },
  { name: 'Vazirmatn', use: 'Persian.', license: 'SIL Open Font License 1.1' },
];

/** The typefaces that replace today's banned fonts (Vazirmatn adds Persian, which today's don't carry). */
export const FONTS_REPLACED_BY: readonly string[] = ['Gloock', 'Onest'];

/** A property of the sky material, in a sentence or two. */
export interface SkyProperty {
  readonly title: string;
  readonly text: string;
}

/** The sky material's corners, depth, focus and icons. */
export const SKY_PROPERTIES: readonly SkyProperty[] = [
  {
    title: 'Corners',
    text: '4 px for controls, a 28 px squircle for panels and cards, a 44 px squircle for large surfaces. No pills, and never 8, 12, 16 or 24.',
  },
  {
    title: 'Depth',
    text: 'Floating panels get a 1 px edge and an unblurred paper offset. Dialogs sit on a night scrim at 55 %, with no blur.',
  },
  { title: 'Focus', text: 'The sun ring: white, then night, then sun outside.' },
  {
    title: 'Icons',
    text: 'Our own set of 45 filled shapes with cut-outs. No icon library, and no sparkle for AI: the coach is a compass.',
  },
];

/**
 * The sky material's state: its foundations are in code since #645 (the tokens, Fluent restyled on them, the fonts and
 * the icons), while the rest of it is still drawn on the canvas first.
 */
export const SKY_STATE = 'Foundations in code';

/** The canvas page that holds the sky material's library. */
export const SKY_CANVAS_PAGE = 'page-library';

/** The page's sections, in order, each with the anchor its heading carries. */
export const MATERIALS_SECTIONS = [
  { id: 'status', title: 'Status' },
  { id: 'rules', title: 'Rules decided' },
  { id: 'sky', title: 'Sky material (the design system)' },
  { id: 'today', title: 'The material today' },
  { id: 'components', title: 'Approved components' },
  { id: 'to-decide', title: 'To decide' },
] as const;
