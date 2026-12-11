# ADR-0058: A sign-in page on the painting: the hero's scene behind it, the form on glass, Fluent on a painted theme

- Status: Accepted
- Date: 2026-12-06
- Amended: 2026-12-11 by [ADR-0064](0064-sky-material-xomonis-own-design-system.md): the painted frame's words are in Sky material's fonts (Gloock for the title, which stands upright, Onest for the rest), and `PaintedTheme` builds on Sky material's light theme. Its orange call to action and glass fields move to Sky material in a follow-up

## Context

The home page is a painting ([ADR-0053](0053-the-home-hero-is-a-painting.md), [ADR-0056](0056-the-home-page-is-painted-throughout.md)): a sky with its own colours, the same in light and dark, drawn on the server and styled by CSS Modules. Every other page keeps [ADR-0019](0019-fluent-ui-everywhere.md): Fluent's `makeStyles` and theme tokens. ADR-0053 says another CSS Module needs its own decision.

On 2026-12-06 the founder asked for the console's sign-in at `/product/login` to be redesigned after the home page (#603). It was the plain centred card every auth page uses.

Two things about a form on the sky don't fit what exists:

- **The page is a painting, so it is a server component with literal colours**, as the hero is and for the same reasons. That means a CSS Module outside `modules/landing`.
- **The form is Fluent**, and its fields, labels, button and messages take their colours from the system's theme. In dark mode they would be light words on light glass over a sky that doesn't change.

## Decision

1. **`SkyAuth`** (`modules/auth/ui/sky-auth.tsx`) is the painted frame of a sign-in page: a server component that shows the hero's own scene (`HeroScene` and its fonts, from `modules/landing/ui`), the logo in the hero's ink, an eyebrow, the page's one h1 in the hero's serif with its last word in italic over the squiggle, and a glass card for the form. It never copies the scene: the door on a sign-in page is the home page's door.
2. **It is styled by one CSS Module**, `modules/auth/ui/sky-auth.module.css`, with the painting's colours written in it. It styles the frame only. The scene keeps the hero's module, including its phone layout, whose media query and `--scene-h` the frame follows.
3. **Inside the card, Fluent runs on a painted theme** (`shared/ui/painted-theme.tsx`, `PaintedTheme`): the site's light theme with the hero's ink for words and lines, its orange for the primary button, white glass for the fields, in light and dark alike. The form's components are untouched: they read the same tokens. The colours are named constants beside the theme (`PAINTING`), and a test checks their contrast.
4. **Nothing on the page moves.** The hero's motion runs only under its own `data-motion`, which this page never sets, so it needs no pause control (WCAG 2.2.2) and no client code for the scene.
5. **On a phone and an upright tablet** the page is laid out as the hero is there: the title, the scene with the door and the traveller, then the form on glass over the scene's foot.
6. **`/product/login` is the first page on it.** The sign-in itself (`ConsoleSignInForm`) is unchanged. Another auth page moves to `SkyAuth` only when the founder asks; until then they keep `AuthCard`.
7. **Colour contrast holds as in ADR-0053**: every word reads at WCAG AA on the glass or the sky behind it, checked by axe in both themes and by the painted theme's own test.

## Consequences

- The console's sign-in arrives drawn, with the scene in the server's HTML; with scripts off it shows the painting, the title and a note to turn JavaScript on.
- `modules/auth/ui` imports `modules/landing/ui` (the scene and its fonts), through its public surface. A change to the hero's scene or to its phone layout shows on the sign-in too, and the sign-in's browser tests (`e2e/console-sign-in.spec.ts`) will say so.
- A third place holds the painting's colours: the hero's module, the header's `HERO_LOOK`, and now `PAINTING` with `sky-auth.module.css`. A repaint must change all of them.
- A second Fluent theme exists. It is only for forms on the painting; nothing else may use it to escape the system's theme.
- The security check's widget follows the system's theme when Cloudflare shows it, as before: it is Cloudflare's frame, and it shows only when Cloudflare wants a click.

## Alternatives considered

- **Restyle `AuthCard` for every auth page at once:** the founder asked for one page. Eight routes share `AuthCard`, some with long forms (sign-up's password checklist, the code page) that need their own look on a phone. `SkyAuth` is ready for them when asked.
- **Keep the system's theme inside the card, with a dark glass in dark mode:** dark glass over a morning sky reads as a hole in the painting, and needs a second set of contrast checks.
- **Style the form's fields with CSS overrides instead of a theme:** dozens of selectors against Fluent's own classes, broken by any Fluent update. Tokens are the interface Fluent gives for this. One override remains, on the card's submit button, for the pill shape and height of the hero's calls to action.
- **A copy of the scene, or a raster image of it:** two paintings to keep alike, or a heavy, blurry picture. The scene is already static markup.
- **Let the scene move, with the hero's pause control:** motion behind a form distracts from it, and would bring the hero's client code to a page that needs none.
