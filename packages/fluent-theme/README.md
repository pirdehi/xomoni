# @xomoni/fluent-theme

Xomoni's [Fluent UI](https://react.fluentui.dev) themes ([ADR-0019](../../docs/adr/0019-fluent-ui-everywhere.md)): the main entry holds the extension dashboard's, and `@xomoni/fluent-theme/sky` xomoni.com's, Fluent restyled as Sky material ([ADR-0064](../../docs/adr/0064-sky-material-xomonis-own-design-system.md)). The extension never loads the second, and keeps its look until it is simplified.

| Export | What it is |
| --- | --- |
| `XOMONI_BRAND` | Xomoni's blue (`#2a78d6` at shade 80) in Fluent's 16 brand shades. |
| `XOMONI_BRAND_AA` | Xomoni's blue, a shade deeper, for light mode's buttons and blue text, and dark mode's primary button while hovered: Xomoni's blue itself carries white text at only 4.4:1. |
| `xomoniLightTheme(font?)`, `xomoniDarkTheme(font?)` | Fluent's web themes with that brand ramp and Xomoni's warm neutrals. An app that loads its own font passes it. Text meets WCAG AA (4.5:1) on every surface, which the tests check (#342), the blue a quiet button's text turns while hovered or selected, and a primary button's text at rest, hovered, pressed and selected included (#345). Muted text inside a quiet control that is hovered, pressed or open takes that state's own muted grey (`colorNeutralForeground3Hover`, `…Pressed`, `…Selected`), which keeps 4.5:1 where the resting grey falls short (#389). |
| `XOMONI_FONT` | The system font stack, with Vazirmatn for Persian text. |
| `themeVariables(theme)` | A theme as CSS custom property declarations, the variables Fluent's provider sets. xomoni.com puts the dark theme's under `html[data-theme="dark"]`, which its head script sets before the first paint when the person chose Dark (ADR-0065), so server-rendered pages never flash. |
| `SKY_BRAND` (`/sky`) | Fluent's 16 brand shades built around Sky's night, `#161B3D` at shade 80. |
| `skyLightTheme(font?)`, `skyDarkTheme(font?)` (`/sky`) | xomoni.com's themes, from `@xomoni/sky-material`: night as the primary action (a mist fill with night words in dark), paper and mist, ink and ink-soft, Sky's lines, link and danger, success, warning and danger from the meadow, noon and dusk hours (their solid fills the hours' light washes in dark, under night words, as the primary is), corners 4 on controls, 28 on panels, 44 on large surfaces, every shadow the lift (none at rest), a night focus ring (the sun around night in dark), Onest. Their tests compute every word's contrast in both. |
| `SKY_PAGE_BACKGROUND` (`/sky`) | Mist and night, the page in each Sky theme, for CSS that paints before React mounts. |
| `PAGE_BACKGROUND` | The page color in each mode, equal to the theme's `colorNeutralBackground3`, for CSS that paints the page before React mounts. |

Depends on `@fluentui/react-components` (a peer dependency; each app installs it) and, for `/sky`, `@xomoni/sky-material`. Tests: `npm test -w @xomoni/fluent-theme`.
