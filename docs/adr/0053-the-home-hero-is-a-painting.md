# ADR-0053: The home page's hero is a painting: static SVG from the server, its own palette, one CSS Module

- Status: Accepted
- Date: 2026-12-04

## Context

On 2026-12-04 the founder approved the home page's new first section (#571), *the threshold scene*: a painterly sky with stairs rising to a door, a ghostly traveller climbing them, clouds drifting in three depths, and the four questions every personal brand begins with taking turns in it. The approved prototype is one HTML file whose script builds the scene in the browser.

[ADR-0019](0019-fluent-ui-everywhere.md) says every interface is styled with Fluent's `makeStyles` and theme tokens, never with literal colours, and its reviews reject literal colours. Three things about the hero don't fit that:

- **It is a painting.** Its sky, cream door, orange light and ink-green words are one palette, chosen together. Light and dark mode can't swap them for theme tokens: the sky is a sky in both, and the words must keep their contrast against it, which a dark theme's light text would lose.
- **It should be drawn once, on the server.** The scene is a few hundred SVG elements under paint filters (`feTurbulence`, `feDisplacementMap`). Built by a script, it would arrive as code, run on every visit and draw late. As a server component it is static markup. But `makeStyles` is a React hook on Fluent's renderer, which runs only in client components.
- **Its motion needs CSS a hook can't give well.** Keyframes with per-element custom properties, `:is()` across the hero, container query units for a canvas that covers the hero like `preserveAspectRatio="xMaxYMax slice"`, and `prefers-reduced-motion`. And the motion must stay cheap: each drifting cloud is its own element moved by `transform`, so its filters are painted once and composited, never re-rasterised each frame.

## Decision

1. **The hero is a server component** (`modules/landing/ui/home-hero.tsx`, `hero-scene.tsx`), drawn from a pure, seeded geometry function in `domain/hero-scene.ts`. No script builds or draws the scene. The only client code is the question cycle and the pause control (`hero-motion.tsx`).
2. **It is styled by one CSS Module**, `modules/landing/ui/home-hero.module.css`, with the painting's colours written in it, the same in light and dark. This was the only CSS Module on xomoni.com; another needs its own decision. ([ADR-0056](0056-the-home-page-is-painted-throughout.md) extended the painting to the whole home page, with two more modules.)
3. **The site header takes the painting's look** on the home page only (`shared/ui/site-chrome.tsx`, `SiteHeader`'s `hero`): no bar at the top, a glass pill for its links, the hero's ink and an orange call to action, with those few colours as named constants beside it (`HERO_LOOK`). _Amended on 2026-12-06 (#612):_ past the hero the header was Fluent's usual bar on theme tokens, near-black in a dark theme, with *Sign in* in Fluent's blue, a bar that belonged to no part of the painted page ([ADR-0056](0056-the-home-page-is-painted-throughout.md)), and the logo's blue and green arms sank into the sky at the top. Now the header keeps the painting's look all the way down, in light and dark alike: at the top, a deeper sky (the painting's night, eased out before the hero's words) behind the logo, whose letters are cream, deeper from 960 px (74 % in the corner, 56 % on a phone) as the founder asked on 2026-12-07; once the page scrolls, a bar of smoked glass (the night at 66 %, blurred), with the pill, *Sign in*, *Dashboard* and the menu button outlined in cream on it. The smoke is dark enough that cream words read at 5:1 even with white behind the glass, so no part of the page can drop them below AA. `data-look` is `clear` or `smoke`.
4. **Motion rules for the hero:** each moving part is an element of its own (an `<svg>` per cloud, the halo, the door's light, the spill and the aura; a `<span>` per mote), moved by `transform` and `opacity` only. Nothing moves until the page has hydrated and so can stop it; everything stops off screen, in a hidden tab, under `prefers-reduced-motion`, and with the visible *Pause motion* button (WCAG 2.2.2).
5. **Colour contrast still holds**: every word in the hero reads at WCAG AA against the painting behind it, checked by axe and by measuring the rendered page. Where the concept's colours fell short, the painting gives way, not the contrast: the call to action's orange is deepened, the header's links sit on glass, and the phone's sky is lighter behind the words.

Everything else on the site keeps ADR-0019.

## Consequences

- The hero arrives drawn: its first question, its words and its scene are in the server's HTML, with nothing to run first. With scripts off, it shows and nothing moves.
- Two ways of styling live in the website: Griffel for every interface, a CSS Module for one painting. The README of `modules/landing` and this ADR say where the line is.
- The hero's colours are not themeable. A future change of Xomoni's palette must repaint the hero by hand.
- The hero's fonts, Fraunces with its softness axis and italic, and Inter, were self-hosted with `next/font` as the brand book's are (#566), so the Content-Security-Policy stays `font-src 'self'`. _Amended on 2026-12-11 by [ADR-0064](0064-sky-material-xomonis-own-design-system.md):_ its words are now in Sky material's fonts, Gloock for the question and Onest for the rest, the site's own; the painting is unchanged.

## Alternatives considered

- **Keep the prototype's script, building the scene in the browser:** code on every visit, a late first paint, and a script that touches the DOM under Trusted Types. Rejected by the brief.
- **A client component on `makeStyles`, with the scene passed in from the server:** the scene would still be static, but the colours would be the same literals, and keyframes with custom properties, container units and the hero-wide selectors fit Griffel badly. It changes nothing ADR-0019 cares about.
- **Theme tokens for the hero's colours:** the dark theme would put light words on a light sky, or need a second painting.
- **A raster image or video of the scene:** heavy, blurry at some sizes, and the founder asked for something painted, not filmed; motion would need a video, which can't be paused per part or honour reduced motion as well.
