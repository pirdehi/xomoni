// Sky material's icons (ADR-0064), ported from the design library's `lib/icons.py`, the source of truth: filled
// shapes on a 24 grid, each path with its own fill rule, so a cut-out (the even-odd rule) shows the ground through it.
// Generated from that file; change an icon there first, in the same style, then here.

/** The size of the grid every icon is drawn on: its `viewBox` is `0 0 24 24`. */
export const SKY_ICON_GRID = 24;

/**
 * Every icon's name, in the design library's order. The set is closed: a new icon is drawn in the library first, in
 * the same style (24 grid, filled, cut-outs), never taken from a stock set.
 */
export const SKY_ICON_NAMES = [
  'door',
  'home',
  'book',
  'footprint',
  'plan',
  'calendar',
  'user',
  'settings',
  'sign-out',
  'search',
  'close',
  'menu',
  'chevron-down',
  'chevron-right',
  'chevron-left',
  'arrow-right',
  'check',
  'plus',
  'minus',
  'edit',
  'trash',
  'download',
  'upload',
  'copy',
  'link',
  'external',
  'eye',
  'eye-off',
  'lock',
  'mail',
  'bell',
  'info',
  'warning',
  'error',
  'success',
  'more',
  'filter',
  'sort',
  'play',
  'pause',
  'sun',
  'moon',
  'system',
  'coach',
  'chart',
  'clock',
  'sun-mark',
] as const;

/** The name of one of Sky material's icons. */
export type SkyIconName = (typeof SKY_ICON_NAMES)[number];

/**
 * One filled path of an icon: its SVG path data, and its fill rule, which is also its clip rule. `evenodd` turns an
 * inner shape into a cut-out; `nonzero` fills every shape.
 */
export interface SkyIconPath {
  /** The SVG path data, on the 24 grid. */
  readonly d: string;
  /** The fill rule (and clip rule) the path is drawn with. */
  readonly rule: 'evenodd' | 'nonzero';
}

/**
 * Each icon's paths, in drawing order. An icon has no colour of its own: it is filled with `currentColor`, the text's
 * colour. `door` is Discovery's, the arched door of the home page's painting (#687). `sun-mark` is the half disc of the sun, which only the one main action on a screen carries before its label.
 */
export const SKY_ICONS: Readonly<Record<SkyIconName, readonly SkyIconPath[]>> = {
  door: [
    { d: 'M4 20V9.5a8 8 0 0 1 16 0V20z M9 20v-9.6a3 3 0 0 1 6 0V20z', rule: 'evenodd' },
    { d: 'M2 19.6h20V22H2z', rule: 'nonzero' },
  ],
  home: [{ d: 'M12 3 3 10.5V21h6.5v-6h5v6H21V10.5z', rule: 'nonzero' }],
  book: [
    {
      d: 'M2 5.5c3.5-1.3 7-1 10 1.2 3-2.2 6.5-2.5 10-1.2V19c-3.5-1.3-7-1-10 1.2C9 18 5.5 17.7 2 19z M11.3 7.6h1.4v11.6h-1.4z',
      rule: 'evenodd',
    },
  ],
  footprint: [
    {
      d: 'M8 3c2 0 3 2.6 3 5.2S9.8 12.4 8 12.4 5 10.8 5 8.2 6 3 8 3z M8.2 14a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z M16 6c2 0 3 2.6 3 5.2s-1.2 4.2-3 4.2-3-1.6-3-4.2S14 6 16 6z M15.8 17a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z',
      rule: 'nonzero',
    },
  ],
  plan: [{ d: 'M4 17a8 8 0 0 1 16 0z M2 18.8h20v2.2H2z', rule: 'nonzero' }],
  calendar: [
    { d: 'M3 5.5h18V21H3z M5.4 10h13.2v8.6H5.4z', rule: 'evenodd' },
    { d: 'M6.8 2.5h2.4v5H6.8z M14.8 2.5h2.4v5h-2.4z', rule: 'nonzero' },
  ],
  user: [
    {
      d: 'M12 3a4.2 4.2 0 1 1 0 8.4A4.2 4.2 0 0 1 12 3z M3.5 21c.6-4.8 4-7.5 8.5-7.5s7.9 2.7 8.5 7.5z',
      rule: 'nonzero',
    },
  ],
  settings: [
    {
      d: 'M3 5.8h18v2.2H3z M3 11h18v2.2H3z M3 16.2h18v2.2H3z M8 4.2a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z M16 9.4a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z M10 14.6a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4z',
      rule: 'nonzero',
    },
  ],
  'sign-out': [
    { d: 'M4 3h9v4h-2.4V5.4H6.4v13.2h4.2V17H13v4H4z M15 7.5l5.5 4.5-5.5 4.5v-3.3H9v-2.4h6z', rule: 'nonzero' },
  ],
  search: [
    {
      d: 'M10.5 3a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15z M10.5 5.6a4.9 4.9 0 1 0 0 9.8 4.9 4.9 0 0 0 0-9.8z',
      rule: 'evenodd',
    },
    { d: 'M16.6 14.8l5.2 5.2-1.8 1.8-5.2-5.2z', rule: 'nonzero' },
  ],
  close: [
    {
      d: 'M5.4 3.6 12 10.2l6.6-6.6 1.8 1.8-6.6 6.6 6.6 6.6-1.8 1.8-6.6-6.6-6.6 6.6-1.8-1.8 6.6-6.6-6.6-6.6z',
      rule: 'nonzero',
    },
  ],
  menu: [{ d: 'M3 5h18v2.6H3z M3 10.7h18v2.6H3z M3 16.4h12v2.6H3z', rule: 'nonzero' }],
  'chevron-down': [{ d: 'M5 8.5l1.8-1.8L12 11.9l5.2-5.2L19 8.5l-7 7z', rule: 'nonzero' }],
  'chevron-right': [{ d: 'M8.5 19l-1.8-1.8 5.2-5.2-5.2-5.2L8.5 5l7 7z', rule: 'nonzero' }],
  'chevron-left': [{ d: 'M15.5 19l1.8-1.8-5.2-5.2 5.2-5.2L15.5 5l-7 7z', rule: 'nonzero' }],
  'arrow-right': [{ d: 'M3 10.8h13.2l-4.6-4.6 1.8-1.8L21 12l-7.6 7.6-1.8-1.8 4.6-4.6H3z', rule: 'nonzero' }],
  check: [{ d: 'M3.5 12.5l1.9-1.9 4.1 4.1 9.1-9.1 1.9 1.9-11 11z', rule: 'nonzero' }],
  plus: [{ d: 'M10.7 4h2.6v6.7H20v2.6h-6.7V20h-2.6v-6.7H4v-2.6h6.7z', rule: 'nonzero' }],
  minus: [{ d: 'M4 10.7h16v2.6H4z', rule: 'nonzero' }],
  edit: [{ d: 'M15.6 3.6l4.8 4.8L9 19.8l-5.5.7.7-5.5z', rule: 'nonzero' }],
  trash: [
    { d: 'M8.5 3h7v2H21v2.4H3V5h5.5z', rule: 'nonzero' },
    { d: 'M5 9h14l-1.2 12H6.2z M9.4 11.5h1.8v7H9.4z M12.8 11.5h1.8v7h-1.8z', rule: 'evenodd' },
  ],
  download: [
    {
      d: 'M10.7 3h2.6v9.2l3.2-3.2 1.8 1.8L12 17.1l-6.3-6.3 1.8-1.8 3.2 3.2z M3 15h2.6v3.4h12.8V15H21v6H3z',
      rule: 'nonzero',
    },
  ],
  upload: [
    {
      d: 'M10.7 17V7.9L7.5 11.1 5.7 9.3 12 3l6.3 6.3-1.8 1.8-3.2-3.2V17z M3 15h2.6v3.4h12.8V15H21v6H3z',
      rule: 'nonzero',
    },
  ],
  copy: [{ d: 'M8 3h12v12h-3.2V6.2H8z M4 8h12v13H4z', rule: 'nonzero' }],
  link: [
    {
      d: 'M10.6 7.4l2.1-2.1a4.5 4.5 0 0 1 6.4 6.4l-2.1 2.1-1.8-1.8 2.1-2.1a2 2 0 0 0-2.8-2.8l-2.1 2.1z M13.4 16.6l-2.1 2.1a4.5 4.5 0 0 1-6.4-6.4l2.1-2.1 1.8 1.8-2.1 2.1a2 2 0 0 0 2.8 2.8l2.1-2.1z M8.6 13.6l5-5 1.8 1.8-5 5z',
      rule: 'nonzero',
    },
  ],
  external: [
    {
      d: 'M3.5 5H11v2.4H5.9v10.7h10.7V13H19v7.5H3.5z M13 3h8v8h-2.4V7.1l-6.8 6.8-1.7-1.7 6.8-6.8H13z',
      rule: 'nonzero',
    },
  ],
  eye: [
    {
      d: 'M12 5c5 0 8.5 3.8 10 7-1.5 3.2-5 7-10 7S3.5 15.2 2 12c1.5-3.2 5-7 10-7z M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z',
      rule: 'evenodd',
    },
    { d: 'M12 10.3a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z', rule: 'nonzero' },
  ],
  'eye-off': [
    {
      d: 'M12 5c5 0 8.5 3.8 10 7-1.5 3.2-5 7-10 7S3.5 15.2 2 12c1.5-3.2 5-7 10-7z M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z',
      rule: 'evenodd',
    },
    { d: 'M3.6 2.2 21.8 20.4 20.4 21.8 2.2 3.6z', rule: 'nonzero' },
  ],
  lock: [
    { d: 'M7 10V8a5 5 0 0 1 10 0v2h-2.4V8a2.6 2.6 0 0 0-5.2 0v2z', rule: 'nonzero' },
    { d: 'M4.5 10h15v11h-15z M11 13.5h2v4h-2z', rule: 'evenodd' },
  ],
  mail: [{ d: 'M3 5h18v14H3z M5 7l7 5.6L19 7z', rule: 'evenodd' }],
  bell: [
    { d: 'M12 3a6 6 0 0 1 6 6v4.5l2 3V18H4v-1.5l2-3V9a6 6 0 0 1 6-6z M9.5 19.5h5a2.5 2.5 0 0 1-5 0z', rule: 'nonzero' },
  ],
  info: [
    {
      d: 'M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19z M10.8 10.5h2.4v7h-2.4z M12 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
      rule: 'evenodd',
    },
  ],
  warning: [
    {
      d: 'M12 2.5 22.5 20.5h-21z M10.9 8.5h2.2l-.3 6.5h-1.6z M12 16.2a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8z',
      rule: 'evenodd',
    },
  ],
  error: [
    {
      d: 'M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19z M8.3 9.9l1.6-1.6 2.1 2.1 2.1-2.1 1.6 1.6-2.1 2.1 2.1 2.1-1.6 1.6-2.1-2.1-2.1 2.1-1.6-1.6 2.1-2.1z',
      rule: 'evenodd',
    },
  ],
  success: [
    {
      d: 'M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19z M6.9 12.4l1.6-1.6 2.4 2.4 4.9-4.9 1.6 1.6-6.5 6.5z',
      rule: 'evenodd',
    },
  ],
  more: [
    {
      d: 'M5 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z M19 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
      rule: 'nonzero',
    },
  ],
  filter: [{ d: 'M3 4h18l-7 8v6l-4 2.5V12z', rule: 'nonzero' }],
  sort: [{ d: 'M7 3l4.5 5H8.3v13H5.7V8H2.5z M17 21l-4.5-5h3.2V3h2.6v13h3.2z', rule: 'nonzero' }],
  play: [{ d: 'M7 4.5v15l12.5-7.5z', rule: 'nonzero' }],
  pause: [{ d: 'M6 4.5h4v15H6z M14 4.5h4v15h-4z', rule: 'nonzero' }],
  sun: [
    {
      d: 'M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z M11 1.5h2V5h-2z M11 19h2v3.5h-2z M1.5 11H5v2H1.5z M19 11h3.5v2H19z M17.6 4.9l1.5 1.5-2.5 2.5-1.5-1.5z M4.9 6.4l1.5-1.5 2.5 2.5-1.5 1.5z M15.1 16.6l1.5-1.5 2.5 2.5-1.5 1.5z M6.4 19.1l-1.5-1.5 2.5-2.5 1.5 1.5z',
      rule: 'nonzero',
    },
  ],
  moon: [{ d: 'M14.5 3a9 9 0 1 0 6.5 13.5A7.5 7.5 0 0 1 14.5 3z', rule: 'nonzero' }],
  system: [{ d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M12 5.4a6.6 6.6 0 0 0 0 13.2z', rule: 'evenodd' }],
  coach: [
    { d: 'M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19z M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', rule: 'evenodd' },
    { d: 'M16 8l-2.4 5.6L8 16l2.4-5.6z', rule: 'nonzero' },
  ],
  chart: [{ d: 'M3 19.4h18V21H3z M4.5 12h3.4v6H4.5z M10.3 8h3.4v10h-3.4z M16.1 4h3.4v14h-3.4z', rule: 'nonzero' }],
  clock: [
    { d: 'M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19z M10.8 6.5h2.4v4.9l3.3 1.9-1.2 2.1-4.5-2.6z', rule: 'evenodd' },
  ],
  'sun-mark': [{ d: 'M1 15a11 11 0 0 1 22 0z', rule: 'nonzero' }],
};

/** Whether `value` names one of Sky material's icons: a guard for names that come from data rather than code. */
export function isSkyIconName(value: unknown): value is SkyIconName {
  return typeof value === 'string' && (SKY_ICON_NAMES as readonly string[]).includes(value);
}
