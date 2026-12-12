# Sky material

Xomoni's own design system, approved by the founder on 2026-12-11 from direction 3, *Time of day* ([ADR-0064](../adr/0064-sky-material-xomonis-own-design-system.md)). It must never look like the defaults AI tools pick.

The home page's painting (the sky, clouds, door, stairs, traveller, light and day bands) is never changed. Only the material changes: type, icons, buttons, fields, menus, cards and the rest.

This page is the spec code follows. The design library on the founder's design canvas holds the boards each component is drawn on before it is built.

## Where it lives in code

| What | Where |
| --- | --- |
| The tokens, typed | [`@xomoni/sky-material`](../../packages/sky-material/README.md), `src/tokens.ts` |
| The tokens as `--sky-*` custom properties, `.sky-grain` and `.sky-squircle` | `@xomoni/sky-material/sky.css`, imported once by the website's root layout |
| The text pairs and their contrast | `@xomoni/sky-material`, `src/contrast.ts`, computed by its tests |
| The icons, as data | `@xomoni/sky-material`, `src/icons.ts`; drawn by `SkyIcon` (`apps/web/src/shared/ui/sky-icon.tsx`) |
| Fluent's themes from the tokens | `@xomoni/fluent-theme/sky`: `skyLightTheme`, `skyDarkTheme` |
| The fonts, self-hosted | `apps/web/src/shared/ui/sky-fonts.ts` |
| The banned list's check | `npm run sky:check` (`tooling/check-sky-defaults.mjs`), in `npm run verify` |

The extension keeps its earlier look until it is simplified.

## Tokens

### Grounds and text

| Token | Value | Use |
| --- | --- | --- |
| Mist | `#F3F5F8` | The page |
| Paper | `#FFFFFF` | Cards, fields and menus |
| Line | `#C9CFDA` | Field edges |
| Line soft | `#E1E5EC` | Dividers; the disabled fill |
| Ink | `#121514` | Text |
| Ink soft | `#4A5260` | Second text |
| Ink faint | `#8C94A6` | Disabled text only |
| Link | `#1D5FC0` | Links, underlined 2 px with a 5 px offset |

### Hours

Pale matte washes, each with its own deep tone for the text or icon on it:

| Hour | Wash | Deep tone | Means |
| --- | --- | --- | --- |
| Dawn | `#E6DEF6` | `#3F2A6E` | Discovery, the tests (since 2026-12-12, #687) |
| Morning | `#CFE2FB` | `#1D3F78` | Brand book, info |
| Noon | `#FFE6A8` | `#6B4300` | Planning, warning, coach |
| Dusk | `#F9D3CB` | `#7A2318` | Footprint, error |
| Meadow | `#CDEDD9` | `#0B5C36` | Success, saved |

### Night, sun and danger

- **Night `#161B3D`** is the primary action, tooltips and the dark ground. Hover is `#222A55`; pressed is `#0E1230`.
- **Sun `#FDB022`:**
  - the half-sun glyph on the one main action (the `sun-mark` icon, a half disc);
  - the outer ring of focus;
  - the "you are here" marker.
- **Danger** `#B42318`, with white text.
- **The logo's red, green and blue** (`#F04438`, `#12B76A`, `#2E90FA`; its yellow is the sun) are only for tiny markers. Never a fill behind text.

### Dark

Dark is only ever a signed-in person's choice: Light, Dark or System on their account page, light for everyone else ([ADR-0065](../adr/0065-the-website-opens-light-the-person-chooses.md)).

- Ground `#161B3D`; surface `#1F2650`, surface 2 `#283063`; line `#3A4378`.
- Text `#F3F5F8`, text soft `#B9C0D6`.
- Hour washes `#3A2F5E` (dawn), `#2A3D6E`, `#4D4426`, `#4F2E3A`, `#24483F`, with the light hour colour (the day's wash) as their text.
- The primary action becomes mist `#F3F5F8` with night text and the sun.
- The lift becomes a `#3A4378` edge with a black step at 28 %.

### Contrast

Every documented text pair reads at WCAG AA, 4.5:1, or better. `@xomoni/sky-material`'s tests compute each one, for example meadow's deep tone on its wash at 6.4:1, dawn's at 9.1:1 (and its light wash on its night wash at 9.2:1), ink on mist at 16.8:1 and mist on night at 15.3:1. Disabled text is exempt, which is why ink faint is only ever disabled.

## Type

- **Gloock** 400, only for display text at 32 px and up (72, 56, 44, 36). Never on buttons, labels or the interface. It has no italic: an accent word in a Gloock title stands upright, and pages turn off the browser's fake italic (`font-synthesis-style: none`).
- **Onest** for everything else: 12 caption, 13 small, 15 body, 17 lead, 20 and 24 headings at weight 600. Labels and buttons are 600.
- **Vazirmatn** for Persian.
- All three are under the SIL Open Font License and served by xomoni.com itself.
- **No capitals with wide letter-spacing, no "A · B" meta strings, no 01/02/03 numbering.**

## Corners

Three values, nothing else:

| Corner | Used on |
| --- | --- |
| `4px` | Every control: buttons, fields, chips, tooltips, checkboxes, tabs, table cells |
| `28px` and the squircle | Floating panels and cards: menus, popovers, dialogs, toasts, cards |
| `44px` and the squircle | Large surfaces: sections, hero panels, cards of 480 px and up |

- Circles only for the radio, the avatar, the switch's sun knob and emblems.
- **Never pills, never 8, 12, 16 or 24.**
- The squircle is `corner-shape: squircle` (`.sky-squircle`; add `.sky-squircle-surface` for 44). Where a browser lacks it, the corner falls back to a round one of 0.55 times the radius, which draws the same weight. A mask of the curve would also clip the lift.

## Material

- **Matte:** no glass, no backdrop blur, no blurred drop shadows.
- **Grain:** hour washes and large surfaces carry `.sky-grain`. Fields and text areas don't.
- **Lift:** floating panels use `box-shadow: var(--sky-lift)`, a 1 px edge plus an unblurred paper offset.
- **Scrim:** dialogs dim the page with `var(--sky-scrim)` (night at 55 %), no blur.
- **Focus** is the "sun ring": `box-shadow: var(--sky-focus)` (white, night, then sun outside). It is the same in dark.

## Space and motion

- **Space:** 4, 8, 12, 16, 24, 32, 48, 64, 96 (`--sky-space-1` to `--sky-space-9`). Controls are 32, 44 or 52 high.
- **States** change in 160 ms, easing out.
- **Panels** open in 200 ms: the light comes up (opacity) and they rise 4 px.
- **Nothing** fades in on scroll, and `prefers-reduced-motion` is respected: everything just appears.
- **The spinner** is the half sun rising, a rotating arc in sun on night.

## Buttons

| Size | Height | Text |
| --- | --- | --- |
| S | 32 | 13 |
| M | 44 | 15 |
| L | 52 | 17 |

| Kind | Look |
| --- | --- |
| Primary | Night fill, mist text, the sun-mark before the label. One per screen. |
| Secondary | Paper fill, 1.5 px inset night edge |
| Quiet | Night text, underlined on hover |
| Danger | `#B42318` fill |
| On-sky | Paper fill, night text, no edge; for use over the painting |
| Icon button | 4 px corner, 44 square |

| State | Look |
| --- | --- |
| Hover | Night 2 |
| Pressed | Night 3, moved 1 px down |
| Disabled | `#E1E5EC` fill, `#8C94A6` text, no sun |
| Loading | The sun-mark becomes the spinner, and the label stays |

## Icons

Xomoni's own set of 47: the 46 of the interface and the half-sun mark. The door, Discovery's emblem, joined on 2026-12-12 (#687). Each is filled shapes with cut-outs on a 24 grid, in `currentColor`. `SkyIcon` draws one by name, hidden from assistive technology unless it is given a label. Only these icons are used; a new one is drawn in the same style and added to the set. Fluent's icons are replaced component by component.

## The banned list

`npm run sky:check` fails when the website's CSS Modules or `makeStyles` files add:

- a banned font: Inter, Geist, Roboto, Fraunces, Instrument Serif or Sans, Space Grotesk;
- `backdrop-filter`;
- a pill radius: `9999px`, `999px`, `50vh`;
- a radius of 8, 12, 16 or 24 px.

Today's uses are in `tooling/sky-defaults-baseline.json`, which only shrinks: when a use is removed, `node tooling/check-sky-defaults.mjs --update` records it, and the update refuses to grow the baseline.

## Copy

English, in sentence case, short and plain. Example data uses the name "Sam", never a real person.
