// Sky material's tokens (ADR-0064, docs/design/sky-material.md): the values the founder approved on 2026-12-11, from
// direction 3, "Time of day". This file is their one source in code; `sky.css` writes the same values as `--sky-*`
// custom properties, and `tests/tokens.test.ts` holds the two to each other. A change of a value changes both.

/** The grounds: mist is the page, paper is cards, fields and menus; `line` edges fields, `lineSoft` divides. */
export const SKY_GROUND = {
  mist: '#F3F5F8',
  paper: '#FFFFFF',
  line: '#C9CFDA',
  lineSoft: '#E1E5EC',
} as const;

/**
 * The text colours. `inkFaint` is for disabled text only, which WCAG exempts: it is never the colour of something a
 * person must read. Links are `link`, underlined 2 px with a 5 px offset.
 */
export const SKY_TEXT = {
  ink: '#121514',
  inkSoft: '#4A5260',
  inkFaint: '#8C94A6',
  link: '#1D5FC0',
} as const;

/** One hour of the day: a pale matte wash, and the deep tone of the text or icon set on it. */
export interface SkyHour {
  /** The wash: a pale, matte ground that carries `.sky-grain`. */
  readonly wash: string;
  /** The text or icon on the wash, at WCAG AA or better. */
  readonly deep: string;
}

/**
 * The five hours, each a meaning across the site: dawn is Discovery, the tests a person starts with (added on
 * 2026-12-12, #687), morning the brand book and information, noon planning, the coach and warnings, dusk the footprint
 * and errors, meadow success and saved.
 */
export const SKY_HOURS = {
  dawn: { wash: '#E6DEF6', deep: '#3F2A6E' },
  morning: { wash: '#CFE2FB', deep: '#1D3F78' },
  noon: { wash: '#FFE6A8', deep: '#6B4300' },
  dusk: { wash: '#F9D3CB', deep: '#7A2318' },
  meadow: { wash: '#CDEDD9', deep: '#0B5C36' },
} as const satisfies Record<string, SkyHour>;

/** The name of one of the five hours. */
export type SkyHourName = keyof typeof SKY_HOURS;

/** Night: the primary action, tooltips and the dark ground, with the primary action's hover and pressed fills. */
export const SKY_NIGHT = { base: '#161B3D', hover: '#222A55', pressed: '#0E1230' } as const;

/**
 * The sun: the half-sun glyph on the one main action, the outer ring of focus, and the "you are here" marker. Never
 * a fill behind text but night's.
 */
export const SKY_SUN = '#FDB022';

/** The danger fill, for delete and remove, carrying white text. */
export const SKY_DANGER = '#B42318';

/**
 * The logo's four arms (ADR-0054). Only for the mark and tiny markers, never a fill behind text. The yellow arm is
 * the sun.
 */
export const SKY_ARMS = { red: '#F04438', yellow: SKY_SUN, green: '#12B76A', blue: '#2E90FA' } as const;

/**
 * Dark, only ever a signed-in person's choice: a night ground with two surfaces above it, a line, two text colours,
 * each hour's wash at night (with the light hour colour, the day's wash, as its text), and the lift's dark version.
 * The primary action becomes a mist fill with night text and the sun.
 */
export const SKY_DARK = {
  ground: SKY_NIGHT.base,
  surface: '#1F2650',
  surface2: '#283063',
  line: '#3A4378',
  text: '#F3F5F8',
  textSoft: '#B9C0D6',
  hours: { dawn: '#3A2F5E', morning: '#2A3D6E', noon: '#4D4426', dusk: '#4F2E3A', meadow: '#24483F' },
  lift: '0 0 0 1px #3A4378, 0 8px 0 -2px rgba(0, 0, 0, 0.28)',
} as const satisfies { hours: Record<SkyHourName, string> } & Record<string, unknown>;

/**
 * The three corners, in pixels, and nothing else: `control` (4) on everything clicked or typed in, `panel` (28) with
 * the squircle on menus, popovers, dialogs, toasts and cards, `surface` (44) with the squircle on sections, hero
 * panels and cards of 480 px and up. Circles only for the radio, the avatar, the switch's sun knob and emblems. Never
 * a pill, never 8, 12, 16 or 24.
 */
export const SKY_RADIUS = { control: 4, panel: 28, surface: 44 } as const;

/** The squircle: the `corner-shape` panels and surfaces take with their corner. */
export const SKY_CORNER_SHAPE = 'squircle';

/**
 * Where `corner-shape` is missing, a round corner this many times the squircle's radius stands in: a superellipse's
 * corner (n = 4) leaves 0.225 r between the curve and the box's corner on the diagonal, a circle's 0.414 r, so a
 * circle of 0.55 r draws the same weight. A mask of the curve would also clip the lift.
 */
export const SKY_SQUIRCLE_FALLBACK = 0.55;

/** The spacing scale, in pixels. */
export const SKY_SPACE = [4, 8, 12, 16, 24, 32, 48, 64, 96] as const;

/** The heights of a control, in pixels: small, medium and large, with 13, 15 and 17 px text. */
export const SKY_CONTROL_HEIGHT = { s: 32, m: 44, l: 52 } as const;

/**
 * The type scale, in pixels. Gloock only for display text, 32 px and up; Onest for everything else, headings and
 * labels at weight 600. No capitals with wide letter-spacing, no "A · B" meta strings, no 01/02/03 numbering.
 */
export const SKY_TYPE = {
  display: [72, 56, 44, 36],
  displayMin: 32,
  heading: [24, 20],
  lead: 17,
  body: 15,
  small: 13,
  caption: 12,
  strong: 600,
} as const;

/**
 * The three families, all under the SIL Open Font License: Gloock (400) for display, Onest (variable) for the
 * interface, Vazirmatn for Persian. An app that self-hosts them puts its own family in front (`sky.css` reads
 * `--font-sky-display`, `--font-sky-ui` and `--font-sky-fa`).
 */
export const SKY_FONTS = {
  display: "'Gloock', Georgia, serif",
  ui: "'Onest', 'Vazirmatn', system-ui, sans-serif",
  fa: "'Vazirmatn', 'Onest', system-ui, sans-serif",
} as const;

/**
 * The lift of a floating panel (menus, popovers, toasts): a 1 px edge and an unblurred paper step below. Sky material
 * has no blurred shadow anywhere.
 */
export const SKY_LIFT = '0 0 0 1px #DDE2EA, 0 8px 0 -2px rgba(22, 27, 61, 0.1)';

/** What dims the page under a dialog: night at 55 %, never blurred. */
export const SKY_SCRIM = 'rgba(22, 27, 61, 0.55)';

/** The focus ring, the "sun ring": white, night, then the sun outside. The same in dark. */
export const SKY_FOCUS = '0 0 0 2px #FFFFFF, 0 0 0 4px #161B3D, 0 0 0 7px #FDB022';

/**
 * Motion: states change in 160 ms, panels open in 200 ms as the light comes up and they rise 4 px, both easing out.
 * Nothing fades in on scroll, and under `prefers-reduced-motion` everything just appears.
 */
export const SKY_MOTION = { stateMs: 160, panelMs: 200, panelRisePx: 4, easing: 'ease-out' } as const;

/**
 * Every token as the `--sky-*` custom property `sky.css` declares, with its value: the one list the CSS is checked
 * against.
 */
export function skyCustomProperties(): Record<string, string> {
  const px = (value: number) => `${String(value)}px`;
  const props: Record<string, string> = {
    '--sky-mist': SKY_GROUND.mist,
    '--sky-paper': SKY_GROUND.paper,
    '--sky-line': SKY_GROUND.line,
    '--sky-line-soft': SKY_GROUND.lineSoft,
    '--sky-ink': SKY_TEXT.ink,
    '--sky-ink-soft': SKY_TEXT.inkSoft,
    '--sky-ink-faint': SKY_TEXT.inkFaint,
    '--sky-link': SKY_TEXT.link,
    '--sky-night': SKY_NIGHT.base,
    '--sky-night-hover': SKY_NIGHT.hover,
    '--sky-night-pressed': SKY_NIGHT.pressed,
    '--sky-sun': SKY_SUN,
    '--sky-danger': SKY_DANGER,
    '--sky-arm-red': SKY_ARMS.red,
    '--sky-arm-yellow': SKY_ARMS.yellow,
    '--sky-arm-green': SKY_ARMS.green,
    '--sky-arm-blue': SKY_ARMS.blue,
  };
  for (const [name, hour] of Object.entries(SKY_HOURS)) {
    props[`--sky-${name}`] = hour.wash;
    props[`--sky-${name}-deep`] = hour.deep;
  }
  Object.assign(props, {
    '--sky-dark-ground': SKY_DARK.ground,
    '--sky-dark-surface': SKY_DARK.surface,
    '--sky-dark-surface-2': SKY_DARK.surface2,
    '--sky-dark-line': SKY_DARK.line,
    '--sky-dark-text': SKY_DARK.text,
    '--sky-dark-text-soft': SKY_DARK.textSoft,
  });
  for (const [name, wash] of Object.entries(SKY_DARK.hours)) props[`--sky-dark-${name}`] = wash;
  Object.assign(props, {
    '--sky-dark-lift': SKY_DARK.lift,
    '--sky-radius-control': px(SKY_RADIUS.control),
    '--sky-radius-panel': px(SKY_RADIUS.panel),
    '--sky-radius-surface': px(SKY_RADIUS.surface),
    '--sky-squircle-fallback': String(SKY_SQUIRCLE_FALLBACK),
  });
  SKY_SPACE.forEach((value, i) => (props[`--sky-space-${String(i + 1)}`] = px(value)));
  for (const [size, value] of Object.entries(SKY_CONTROL_HEIGHT)) props[`--sky-control-${size}`] = px(value);
  Object.assign(props, {
    '--sky-font-display': `var(--font-sky-display, 'Gloock'), Georgia, serif`,
    '--sky-font-ui': `var(--font-sky-ui, 'Onest'), var(--font-sky-fa, 'Vazirmatn'), system-ui, sans-serif`,
    '--sky-font-fa': `var(--font-sky-fa, 'Vazirmatn'), var(--font-sky-ui, 'Onest'), system-ui, sans-serif`,
    '--sky-lift': SKY_LIFT,
    '--sky-scrim': SKY_SCRIM,
    '--sky-focus': SKY_FOCUS,
    '--sky-motion-state': `${String(SKY_MOTION.stateMs)}ms`,
    '--sky-motion-panel': `${String(SKY_MOTION.panelMs)}ms`,
    '--sky-motion-rise': px(SKY_MOTION.panelRisePx),
    '--sky-ease': SKY_MOTION.easing,
  });
  return props;
}
