# ADR-0064: Sky material: Xomoni's own design system

- Status: Accepted
- Date: 2026-12-11

## Context

On 2026-12-11 the founder set a rule for every Xomoni interface: it must never look like the defaults AI tools pick for a front end. The brand is the product, and a look "any AI would make" undermines it. The research behind the rule named two waves of those defaults:

- **The first wave:** Inter, Geist and Roboto; uniform rounded corners (`rounded-xl`, `2xl`) on everything; blurred drop shadows; glassy, blurred bars; purple gradients; a centred hero over three icon cards; fade-in on scroll; Lucide's icons.
- **The second, "tasteful" wave:** the serif display faces Fraunces and Instrument Serif; cream with terracotta; capitals with wide letter-spacing; "A · B" meta strings; 01/02/03 numbering; pill buttons.

xomoni.com hit many of them: Geist across the site, Fraunces and Inter on the painted pages, stock Fluent UI ([ADR-0019](0019-fluent-ui-everywhere.md)) with its blue, its 4 to 8 px corners and its blurred shadows, glass on the home page.

Five directions were drawn on the founder's design canvas. On 2026-12-11 he chose direction 3, *Time of day*, and named it **Sky material**. Its spec, tokens, icons and boards are in the design library; [the spec in this repository](../design/sky-material.md) is the version code follows.

The home page's painting is Xomoni's own and stays as it is: the sky, clouds, door, stairs, traveller, light and day bands ([ADR-0053](0053-the-home-hero-is-a-painting.md), [ADR-0056](0056-the-home-page-is-painted-throughout.md)). Only the material around it changes: type, icons, buttons, fields, menus, cards and the rest.

## Decision

1. **Sky material is xomoni.com's design system.** Its values have one source in code, the workspace package [`@xomoni/sky-material`](../../packages/sky-material/README.md): typed constants (`tokens.ts`), the same values as `--sky-*` custom properties (`sky.css`, imported once by the root layout), the text pairs with their WCAG contrast computed in a test, and the icons as data. A test holds the TypeScript and the CSS to each other.
2. **The tokens:**
   - **Grounds and text:** mist `#F3F5F8` is the page, paper `#FFFFFF` the cards, fields and menus; lines `#C9CFDA` (field edges) and `#E1E5EC` (dividers); ink `#121514`, ink-soft `#4A5260`, ink-faint `#8C94A6` for disabled text only, link `#1D5FC0`.
   - **Four hours,** each a pale matte wash with its own deep tone: morning (brand book, info), noon (planning, coach, warnings), dusk (footprint, errors), meadow (success, saved).
   - **Night `#161B3D`** is the primary action, tooltips and the dark ground. **Sun `#FDB022`** is the half-sun on the one main action, the outer ring of focus and the "you are here" marker. **Danger `#B42318`** carries white text. The logo's arms are only for the mark and tiny markers.
   - **Dark** is only a signed-in person's choice: a night ground, surfaces `#1F2650` and `#283063`, line `#3A4378`, text `#F3F5F8` and `#B9C0D6`, and the primary action a mist fill with night text.
   - Every documented text pair reads at WCAG AA or better; the package's test computes each (meadow 6.4:1, ink on mist 16.8:1, mist on night 15.3:1).
3. **Fonts, all under the SIL Open Font License:** Gloock (400) only for display text of 32 px and up, Onest for everything else (headings, labels and buttons at 600), Vazirmatn for Persian. They are self-hosted with `next/font` (`shared/ui/sky-fonts.ts`), declared once on `<html>`, so the Content-Security-Policy keeps `font-src 'self'`. Geist is gone from the site; the painted pages' display words are Gloock and the rest Onest. Gloock has no italic, so the accent word of a painted title stands upright over its squiggle.
4. **Corners: three values.** 4 px on every control; 28 px with `corner-shape: squircle` on panels and cards; 44 px with the squircle on large surfaces; circles only for the radio, the avatar, the switch's knob and emblems. Never a pill, never 8, 12, 16 or 24. Where `corner-shape` is missing, `.sky-squircle` falls back to a round corner of 0.55 times the radius, which draws the same weight; a mask of the curve, as the board suggested, would also clip the lift.
5. **Material:** matte. No glass, no backdrop blur, no blurred shadow. A floating panel lifts with a 1 px edge and an unblurred paper step (`--sky-lift`); a dialog dims the page with night at 55 % (`--sky-scrim`); hour washes and large surfaces carry paper grain (`.sky-grain`), fields and text never do. Focus is the sun ring: white, night, then the sun. States change in 160 ms and panels open in 200 ms; nothing fades in on scroll, and reduced motion is respected.
6. **Icons:** Sky material's own 46 (45 for the interface and the half-sun mark), filled shapes with cut-outs on a 24 grid, in `currentColor`, drawn by one component, `SkyIcon` (`shared/ui/sky-icon.tsx`), hidden from assistive technology unless given a label. Fluent's icons are replaced component by component, not all at once.
7. **The banned list is checked.** `npm run sky:check` (in `npm run verify`, so in CI) fails when the website's CSS Modules or `makeStyles` files add a banned font (Inter, Geist, Roboto, Fraunces, Instrument Serif or Sans, Space Grotesk), `backdrop-filter`, a pill radius (`9999px`, `999px`, `50vh`) or a radius of 8, 12, 16 or 24 px. Today's uses are in a committed baseline (`tooling/sky-defaults-baseline.json`) that only shrinks: the check fails when a count rises and when it falls without the baseline being updated, and its `--update` refuses to grow it.
8. **Fluent stays the component engine, restyled.** This amends [ADR-0019](0019-fluent-ui-everywhere.md): the website's themes are `skyLightTheme` and `skyDarkTheme` from `@xomoni/fluent-theme/sky`, Fluent's tokens set from Sky material: the brand ramp built around night, so primary buttons are night; paper and mist; ink and ink-soft; Sky's strokes, link and danger; success, warning and danger from the meadow, noon and dusk hours; corners 4, 4, 4 and 28; every shadow the lift, or none at rest; the focus ring night inside white (in dark, the sun around night, which night alone would lose on a night ground); Onest. Components move to Sky material's own look one by one, as each is drawn and approved.
9. **The extension is deliberately untouched.** It keeps Xomoni's earlier themes, from the package's main entry, which never loads Sky material. Whether and when it takes Sky material is a separate decision, after it is simplified.
10. **The painting is untouchable.** No token, theme or check changes the home page's painting or its CSS for the painting; only its words' fonts changed here.

This amends [ADR-0056](0056-the-home-page-is-painted-throughout.md) and [ADR-0058](0058-a-sign-in-page-on-the-painting.md): the painted pages keep their modules and their painting's colours, but their words are in Sky material's fonts, and their own material (the glass header, the hero's buttons and eyebrow, the 01 to 04 index, the Services menu's glass panel, the painted theme's orange call to action and glass fields) moves to Sky material in a follow-up. Until then those uses sit in the check's baseline.

## Consequences

- The site moves at once: every Fluent component takes night, mist, ink, Sky's corners, the lift and Onest without being edited. What a token can't carry (the squircle, the sun ring's third colour, the sun-mark on the primary action, the grain) comes as each component is redrawn.
- A change of a Sky value is made in `@xomoni/sky-material` and nowhere else in code; its tests fail if the TypeScript and the CSS disagree or a text pair drops below AA.
- Two sets of themes live in `@xomoni/fluent-theme` while the extension keeps its look: the main entry for the extension, `/sky` for the website. The extension's bundle never includes Sky material.
- New CSS can't bring back a banned default unnoticed, and the baseline records what the follow-up must remove from the painted pages.
- The console's brand book shows Sky material's typefaces and colours.
- The home page's painting needs no repaint: its colours stay its own (ADR-0053's consequence holds).

## Alternatives considered

- **Keep stock Fluent with Xomoni's blue:** the look the founder rejected; it is one of the defaults.
- **Replace Fluent now with a headless library and CSS Modules:** the right end state may be that, but it would rewrite every page at once. Restyling Fluent's tokens moves the whole site today, and components are redrawn one by one.
- **Change the extension too:** it will be simplified first; restyling it now would be work thrown away.
- **Direction 1, *Printed matter*, and the others drawn on 2026-12-11:** the founder chose *Time of day*, which grows from the painted sky the home page already has.
- **A lint plugin (stylelint) for the banned list:** another dependency and configuration for four rules over two kinds of file; a small script with a baseline does it, and is tested like the repository's other checks.
