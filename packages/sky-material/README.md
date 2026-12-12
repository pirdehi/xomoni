# @xomoni/sky-material

Sky material, Xomoni's own design system ([ADR-0064](../../docs/adr/0064-sky-material-xomonis-own-design-system.md), [the spec](../../docs/design/sky-material.md)): its values' one source in code. Pure TypeScript and one CSS file, with no framework.

| Export | What it is |
| --- | --- |
| `SKY_GROUND`, `SKY_TEXT` | Mist, paper and the two lines; ink, ink-soft, ink-faint (disabled only) and the link blue. |
| `SKY_HOURS`, `SkyHour`, `SkyHourName` | The five hours, dawn (Discovery, since #687), morning, noon, dusk and meadow, each a pale wash and the deep tone of what is on it. |
| `SKY_NIGHT`, `SKY_SUN`, `SKY_DANGER`, `SKY_ARMS` | Night (the primary action) with its hover and pressed fills, the sun, the danger fill, and the logo's four arms (markers only). |
| `SKY_DARK` | Dark, a signed-in person's choice only: ground, two surfaces, line, two text colours, the hours at night and the dark lift. |
| `SKY_RADIUS`, `SKY_CORNER_SHAPE`, `SKY_SQUIRCLE_FALLBACK` | The three corners (4, 28, 44), the squircle, and the round corner that stands in where `corner-shape` is missing. |
| `SKY_SPACE`, `SKY_CONTROL_HEIGHT`, `SKY_TYPE`, `SKY_FONTS` | The spacing scale, the controls' heights, the type scale, and the three families (Gloock, Onest, Vazirmatn). |
| `SKY_LIFT`, `SKY_SCRIM`, `SKY_FOCUS`, `SKY_MOTION` | The lift of a floating panel, the dialog's scrim, the sun ring of focus, and the durations of motion. |
| `skyCustomProperties()` | Every token as the `--sky-*` property `sky.css` declares: the list the CSS is tested against. |
| `SKY_TEXT_PAIRS`, `contrastRatio`, `relativeLuminance`, `WCAG_AA_TEXT` | Every documented text pair, and WCAG 2's contrast, which the tests compute for each. |
| `SKY_ICONS`, `SKY_ICON_NAMES`, `SKY_ICON_GRID`, `isSkyIconName`, `SkyIconName`, `SkyIconPath` | The 47 icons as path data on a 24 grid, each path with its fill rule. The website draws them with `SkyIcon`. |

`@xomoni/sky-material/sky.css` declares the same values as `--sky-*` custom properties on `:root`, and two helpers:

- `.sky-squircle`: a panel's 28 px squircle (`.sky-squircle-surface` for 44), with `@supports not (corner-shape: squircle)` falling back to a round corner of 0.55 times the radius.
- `.sky-grain`: paper grain multiplied over an hour wash or a large surface, never on fields or text.

A page that self-hosts the fonts sets `--font-sky-display`, `--font-sky-ui` and `--font-sky-fa` (xomoni.com's root layout does, `shared/ui/sky-fonts.ts`).

Used by xomoni.com (the root layout imports `sky.css`) and by `@xomoni/fluent-theme/sky`, which maps Fluent's tokens to these values. The extension doesn't use it yet. Tests, with 100 % coverage: `npm test -w @xomoni/sky-material`. They prove the TypeScript and the CSS agree value for value, that every documented text pair reads at WCAG AA, and that every icon is well formed.
