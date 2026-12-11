// Fluent UI restyled as Sky material (ADR-0064), xomoni.com's themes: Fluent stays the component engine (ADR-0019), and
// its tokens take Sky material's values (`@xomoni/sky-material`). A separate entry point, `@xomoni/fluent-theme/sky`,
// so the extension, which keeps Xomoni's earlier themes from this package's main entry, never loads it.
import {
  type BrandVariants,
  type Theme,
  createDarkTheme,
  createLightTheme,
  webLightTheme,
} from '@fluentui/react-components';
import {
  SKY_DANGER,
  SKY_DARK,
  SKY_FONTS,
  SKY_GROUND,
  SKY_HOURS,
  SKY_LIFT,
  SKY_NIGHT,
  SKY_RADIUS,
  SKY_SUN,
  SKY_TEXT,
  type SkyHour,
} from '@xomoni/sky-material';

/**
 * Fluent's 16 brand shades built around night (`#161B3D` at shade 80): darker towards black below it, lighter towards
 * white above. Fluent derives a few tokens from the ramp alone; every token a person sees is set from Sky material
 * below, so the primary action's hover and pressed fills are night's own, not the ramp's.
 */
export const SKY_BRAND: BrandVariants = {
  10: '#05060D',
  20: '#070914',
  30: '#0A0C1B',
  40: '#0C0F22',
  50: '#0F1229',
  60: '#121631',
  70: '#141837',
  80: SKY_NIGHT.base,
  90: '#323654',
  100: '#4E526C',
  110: '#6A6D83',
  120: '#86889A',
  130: '#A2A4B1',
  140: '#BEBFC9',
  150: '#DADBE0',
  160: '#EFEFF1',
};

/**
 * The page colours behind Sky's surfaces, for CSS that paints the page before React mounts (the website's `<body>` and
 * theme colour): mist in light, night in dark. Each equals its theme's `colorNeutralBackground3`.
 */
export const SKY_PAGE_BACKGROUND = { light: SKY_GROUND.mist, dark: SKY_DARK.ground } as const;

/** Every Fluent shadow, from `shadow2` to `shadow64` and their brand versions, set to one value. */
function shadows(rest: string, floating: string): Partial<Theme> {
  const out: Partial<Theme> = {};
  for (const token of ['shadow2', 'shadow2Brand'] as const) out[token] = rest;
  for (const token of [
    'shadow4',
    'shadow8',
    'shadow16',
    'shadow28',
    'shadow64',
    'shadow4Brand',
    'shadow8Brand',
    'shadow16Brand',
    'shadow28Brand',
    'shadow64Brand',
  ] as const)
    out[token] = floating;
  return out;
}

/**
 * Sky's three corners on Fluent's scale: every control (small, medium, large) is 4 px, panels and cards (extra large
 * to 3XL) 28 px, large surfaces (4XL to 6XL) 44 px; circular stays circular. The squircle itself is CSS
 * (`corner-shape`), which a token can't carry: components that want it add `.sky-squircle`.
 */
const RADII: Partial<Theme> = {
  borderRadiusSmall: `${String(SKY_RADIUS.control)}px`,
  borderRadiusMedium: `${String(SKY_RADIUS.control)}px`,
  borderRadiusLarge: `${String(SKY_RADIUS.control)}px`,
  borderRadiusXLarge: `${String(SKY_RADIUS.panel)}px`,
  borderRadius2XLarge: `${String(SKY_RADIUS.panel)}px`,
  borderRadius3XLarge: `${String(SKY_RADIUS.panel)}px`,
  borderRadius4XLarge: `${String(SKY_RADIUS.surface)}px`,
  borderRadius5XLarge: `${String(SKY_RADIUS.surface)}px`,
  borderRadius6XLarge: `${String(SKY_RADIUS.surface)}px`,
  borderRadiusCircular: webLightTheme.borderRadiusCircular,
};

/**
 * A status (success, warning or danger) from an hour: its wash behind, its deep tone for words and icons, and `solid`
 * for the filled version (a solid badge), with `onSolid` on it.
 */
function status(
  name: 'Success' | 'Warning' | 'Danger',
  colors: { background: string; text: string; border: string; solid: string },
): Partial<Theme> {
  return {
    [`colorStatus${name}Background1`]: colors.background,
    [`colorStatus${name}Background2`]: colors.background,
    [`colorStatus${name}Background3`]: colors.solid,
    [`colorStatus${name}Foreground1`]: colors.text,
    [`colorStatus${name}Foreground2`]: colors.text,
    [`colorStatus${name}Foreground3`]: colors.text,
    [`colorStatus${name}ForegroundInverted`]: colors.background,
    [`colorStatus${name}BorderActive`]: colors.border,
    [`colorStatus${name}Border1`]: colors.background,
    [`colorStatus${name}Border2`]: colors.border,
  };
}

/** A status in light: the hour's wash behind its deep tone, a solid fill of the deep tone. */
const lightStatus = (name: 'Success' | 'Warning', hour: SkyHour) =>
  status(name, { background: hour.wash, text: hour.deep, border: hour.deep, solid: hour.deep });

/**
 * xomoni.com in light, the default for everyone: Fluent's light theme on Sky material. Night is the primary action
 * (mist words on it), paper the cards, fields and menus, mist the page; ink and ink-soft the words; Sky's lines, link
 * blue and danger; the hours for success (meadow), warnings (noon) and errors (dusk); Sky's corners; the lift for
 * every floating thing and no shadow at rest; a focus ring of night inside white. `fontFamily` replaces Onest's stack,
 * for an app that self-hosts it.
 */
export function skyLightTheme(fontFamily: string = SKY_FONTS.ui): Theme {
  const { ink, inkSoft, inkFaint, link } = SKY_TEXT;
  const { mist, paper, line, lineSoft } = SKY_GROUND;
  return {
    ...createLightTheme(SKY_BRAND),
    fontFamilyBase: fontFamily,
    fontFamilyNumeric: fontFamily,
    ...RADII,
    ...shadows('none', SKY_LIFT),
    colorStrokeFocus1: paper,
    colorStrokeFocus2: SKY_NIGHT.base,

    colorNeutralForeground1: ink,
    colorNeutralForeground1Hover: ink,
    colorNeutralForeground1Pressed: ink,
    colorNeutralForeground1Selected: ink,
    colorNeutralForeground2: inkSoft,
    colorNeutralForeground2Hover: ink,
    colorNeutralForeground2Pressed: ink,
    colorNeutralForeground2Selected: ink,
    colorNeutralForeground3: inkSoft,
    colorNeutralForeground3Hover: ink,
    colorNeutralForeground3Pressed: ink,
    colorNeutralForeground3Selected: ink,
    colorNeutralForeground4: inkSoft,
    colorNeutralForeground5: inkSoft,
    colorNeutralForeground5Hover: ink,
    colorNeutralForeground5Pressed: ink,
    colorNeutralForeground5Selected: ink,
    colorNeutralForeground2Link: inkSoft,
    colorNeutralForeground2LinkHover: ink,
    colorNeutralForeground2LinkPressed: ink,
    colorNeutralForeground2LinkSelected: ink,
    colorNeutralForegroundDisabled: inkFaint,

    colorNeutralBackground1: paper,
    colorNeutralBackground1Hover: mist,
    colorNeutralBackground1Pressed: lineSoft,
    colorNeutralBackground1Selected: lineSoft,
    colorNeutralBackground2: mist,
    colorNeutralBackground2Hover: lineSoft,
    colorNeutralBackground2Pressed: line,
    colorNeutralBackground2Selected: lineSoft,
    colorNeutralBackground3: SKY_PAGE_BACKGROUND.light,
    colorNeutralBackground3Hover: lineSoft,
    colorNeutralBackground3Pressed: line,
    colorNeutralBackground3Selected: lineSoft,
    colorNeutralBackground4: mist,
    colorNeutralBackground5: lineSoft,
    colorNeutralBackground6: lineSoft,
    colorNeutralBackgroundDisabled: lineSoft,
    colorNeutralCardBackground: paper,
    colorNeutralCardBackgroundHover: paper,
    colorNeutralCardBackgroundPressed: mist,
    colorNeutralCardBackgroundSelected: lineSoft,
    colorNeutralStencil1: lineSoft,
    colorNeutralStencil2: mist,
    colorSubtleBackgroundHover: lineSoft,
    colorSubtleBackgroundPressed: line,
    colorSubtleBackgroundSelected: lineSoft,

    colorNeutralStroke1: line,
    colorNeutralStroke1Hover: inkFaint,
    colorNeutralStroke1Pressed: inkSoft,
    colorNeutralStroke1Selected: inkFaint,
    colorNeutralStroke2: lineSoft,
    colorNeutralStroke3: lineSoft,
    colorNeutralStroke4: lineSoft,
    colorNeutralStrokeSubtle: lineSoft,
    colorNeutralStrokeDisabled: lineSoft,
    colorNeutralStrokeAccessible: inkSoft,
    colorNeutralStrokeAccessibleHover: ink,
    colorNeutralStrokeAccessiblePressed: ink,
    colorNeutralStrokeAccessibleSelected: SKY_NIGHT.base,

    colorBrandBackground: SKY_NIGHT.base,
    colorBrandBackgroundHover: SKY_NIGHT.hover,
    colorBrandBackgroundPressed: SKY_NIGHT.pressed,
    colorBrandBackgroundSelected: SKY_NIGHT.hover,
    colorCompoundBrandBackground: SKY_NIGHT.base,
    colorCompoundBrandBackgroundHover: SKY_NIGHT.hover,
    colorCompoundBrandBackgroundPressed: SKY_NIGHT.pressed,
    colorCompoundBrandStroke: SKY_NIGHT.base,
    colorCompoundBrandStrokeHover: SKY_NIGHT.hover,
    colorCompoundBrandStrokePressed: SKY_NIGHT.pressed,
    colorCompoundBrandForeground1: SKY_NIGHT.base,
    colorCompoundBrandForeground1Hover: SKY_NIGHT.hover,
    colorCompoundBrandForeground1Pressed: SKY_NIGHT.pressed,
    colorNeutralForegroundOnBrand: mist,
    colorBrandForeground1: SKY_NIGHT.base,
    colorBrandForeground2: SKY_NIGHT.base,
    colorBrandForeground2Hover: SKY_NIGHT.hover,
    colorBrandForeground2Pressed: SKY_NIGHT.pressed,
    colorNeutralForeground2BrandHover: SKY_NIGHT.base,
    colorNeutralForeground2BrandPressed: SKY_NIGHT.pressed,
    colorNeutralForeground2BrandSelected: SKY_NIGHT.base,
    colorNeutralForeground3BrandHover: SKY_NIGHT.base,
    colorNeutralForeground3BrandPressed: SKY_NIGHT.pressed,
    colorNeutralForeground3BrandSelected: SKY_NIGHT.base,
    colorBrandForegroundLink: link,
    colorBrandForegroundLinkHover: link,
    colorBrandForegroundLinkPressed: SKY_NIGHT.base,
    colorBrandForegroundLinkSelected: link,
    colorBrandStroke1: SKY_NIGHT.base,
    colorBrandStroke2: line,
    colorBrandStroke2Hover: inkFaint,
    colorBrandStroke2Pressed: SKY_NIGHT.base,
    colorBrandBackground2: SKY_HOURS.morning.wash,
    colorBrandBackground2Hover: SKY_HOURS.morning.wash,
    colorBrandBackground2Pressed: line,

    ...lightStatus('Success', SKY_HOURS.meadow),
    ...lightStatus('Warning', SKY_HOURS.noon),
    ...status('Danger', {
      background: SKY_HOURS.dusk.wash,
      text: SKY_HOURS.dusk.deep,
      border: SKY_DANGER,
      solid: SKY_DANGER,
    }),
    colorStatusDangerForeground3: SKY_DANGER,
    colorStatusDangerBackground3Hover: SKY_HOURS.dusk.deep,
    colorStatusDangerBackground3Pressed: SKY_HOURS.dusk.deep,
  };
}

/**
 * A status at night: the hour's night wash behind its light colour (the day's wash), and a solid fill of that light
 * colour, as the primary action is a mist fill: words on a fill are night in dark (`colorNeutralForegroundOnBrand`), so a
 * deep fill would lose them.
 */
const darkStatus = (name: 'Success' | 'Warning' | 'Danger', hour: SkyHour, night: string) =>
  status(name, { background: night, text: hour.wash, border: hour.wash, solid: hour.wash });

/**
 * xomoni.com in dark, only ever a signed-in person's choice: a night ground with two surfaces above it and a line,
 * mist and its soft version for words, the primary action a mist fill with night words, links and brand words in the
 * morning's light colour, each status on its hour's night wash, the dark lift, and a focus ring of the sun around
 * night, which night alone would lose on a night ground.
 */
export function skyDarkTheme(fontFamily: string = SKY_FONTS.ui): Theme {
  const { ground, surface, surface2, line, text, textSoft, hours } = SKY_DARK;
  const { mist, paper, lineSoft } = SKY_GROUND;
  const morning = SKY_HOURS.morning.wash;
  return {
    ...createDarkTheme(SKY_BRAND),
    fontFamilyBase: fontFamily,
    fontFamilyNumeric: fontFamily,
    ...RADII,
    ...shadows('none', SKY_DARK.lift),
    colorStrokeFocus1: SKY_NIGHT.base,
    colorStrokeFocus2: SKY_SUN,

    colorNeutralForeground1: text,
    colorNeutralForeground1Hover: text,
    colorNeutralForeground1Pressed: text,
    colorNeutralForeground1Selected: text,
    colorNeutralForeground2: textSoft,
    colorNeutralForeground2Hover: text,
    colorNeutralForeground2Pressed: text,
    colorNeutralForeground2Selected: text,
    colorNeutralForeground3: textSoft,
    colorNeutralForeground3Hover: text,
    colorNeutralForeground3Pressed: text,
    colorNeutralForeground3Selected: text,
    colorNeutralForeground4: textSoft,
    colorNeutralForeground5: textSoft,
    colorNeutralForeground5Hover: text,
    colorNeutralForeground5Pressed: text,
    colorNeutralForeground5Selected: text,
    colorNeutralForeground2Link: textSoft,
    colorNeutralForeground2LinkHover: text,
    colorNeutralForeground2LinkPressed: text,
    colorNeutralForeground2LinkSelected: text,
    colorNeutralForegroundDisabled: SKY_TEXT.inkFaint,

    colorNeutralBackground1: surface,
    colorNeutralBackground1Hover: surface2,
    colorNeutralBackground1Pressed: ground,
    colorNeutralBackground1Selected: surface2,
    colorNeutralBackground2: surface,
    colorNeutralBackground2Hover: surface2,
    colorNeutralBackground2Pressed: ground,
    colorNeutralBackground2Selected: surface2,
    colorNeutralBackground3: SKY_PAGE_BACKGROUND.dark,
    colorNeutralBackground3Hover: surface,
    colorNeutralBackground3Pressed: ground,
    colorNeutralBackground3Selected: surface,
    colorNeutralBackground4: ground,
    colorNeutralBackground5: ground,
    colorNeutralBackground6: surface2,
    colorNeutralBackgroundDisabled: surface2,
    colorNeutralCardBackground: surface,
    colorNeutralCardBackgroundHover: surface2,
    colorNeutralCardBackgroundPressed: ground,
    colorNeutralCardBackgroundSelected: surface2,
    colorNeutralStencil1: line,
    colorNeutralStencil2: surface2,
    colorSubtleBackgroundHover: surface2,
    colorSubtleBackgroundPressed: line,
    colorSubtleBackgroundSelected: surface2,

    colorNeutralStroke1: line,
    colorNeutralStroke1Hover: textSoft,
    colorNeutralStroke1Pressed: text,
    colorNeutralStroke1Selected: textSoft,
    colorNeutralStroke2: line,
    colorNeutralStroke3: surface2,
    colorNeutralStroke4: surface2,
    colorNeutralStrokeSubtle: surface2,
    colorNeutralStrokeDisabled: line,
    colorNeutralStrokeAccessible: textSoft,
    colorNeutralStrokeAccessibleHover: text,
    colorNeutralStrokeAccessiblePressed: text,
    colorNeutralStrokeAccessibleSelected: mist,

    colorBrandBackground: mist,
    colorBrandBackgroundHover: paper,
    colorBrandBackgroundPressed: lineSoft,
    colorBrandBackgroundSelected: lineSoft,
    colorCompoundBrandBackground: mist,
    colorCompoundBrandBackgroundHover: paper,
    colorCompoundBrandBackgroundPressed: lineSoft,
    colorCompoundBrandStroke: mist,
    colorCompoundBrandStrokeHover: paper,
    colorCompoundBrandStrokePressed: lineSoft,
    colorCompoundBrandForeground1: mist,
    colorCompoundBrandForeground1Hover: paper,
    colorCompoundBrandForeground1Pressed: lineSoft,
    colorNeutralForegroundOnBrand: SKY_NIGHT.base,
    colorBrandForeground1: morning,
    colorBrandForeground2: morning,
    colorBrandForeground2Hover: text,
    colorBrandForeground2Pressed: text,
    colorNeutralForeground2BrandHover: morning,
    colorNeutralForeground2BrandPressed: morning,
    colorNeutralForeground2BrandSelected: morning,
    colorNeutralForeground3BrandHover: morning,
    colorNeutralForeground3BrandPressed: morning,
    colorNeutralForeground3BrandSelected: morning,
    colorBrandForegroundLink: morning,
    colorBrandForegroundLinkHover: text,
    colorBrandForegroundLinkPressed: text,
    colorBrandForegroundLinkSelected: morning,
    colorBrandStroke1: mist,
    colorBrandStroke2: line,
    colorBrandStroke2Hover: textSoft,
    colorBrandStroke2Pressed: mist,
    colorBrandBackground2: hours.morning,
    colorBrandBackground2Hover: hours.morning,
    colorBrandBackground2Pressed: line,

    ...darkStatus('Success', SKY_HOURS.meadow, hours.meadow),
    ...darkStatus('Warning', SKY_HOURS.noon, hours.noon),
    ...darkStatus('Danger', SKY_HOURS.dusk, hours.dusk),
    colorStatusDangerBackground3Hover: SKY_HOURS.dusk.wash,
    colorStatusDangerBackground3Pressed: SKY_HOURS.dusk.wash,
    // Fluent's filled badges put night words on these, as on the status fills.
    colorPaletteRedBackground3: SKY_HOURS.dusk.wash,
    colorPaletteGreenBackground3: SKY_HOURS.meadow.wash,
  };
}
