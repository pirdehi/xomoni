# ADR-0056: The home page is painted throughout: the hero's sky carried through a day, on desktop and phone

- Status: Accepted
- Date: 2026-12-04
- Amended: 2026-12-05, from the second section to the whole home page
- Amended: 2026-12-11 by [ADR-0064](0064-sky-material-xomonis-own-design-system.md): the painting stays, its words take Sky material's fonts (Gloock for titles of 32 px and up, Onest for the rest), and its own material (the glass header, the buttons, the glass cards and panels) moves to Sky material in a follow-up; until then, those uses are in the banned-defaults check's baseline

## Context

[ADR-0053](0053-the-home-hero-is-a-painting.md) made the home page's hero a painting, drawn on the server and styled by one CSS Module. It said that module was the only one on xomoni.com, and that another would need its own decision.

On 2026-12-04 the founder asked for the second section, *How it works*, to be designed after the hero (#577): the near clouds the hero's bottom edge cut off carry on over it, in the hero's colours, with no stairs and no door, and the steps on glass cards. This ADR first decided that.

On 2026-12-05 the founder asked for the whole home page to be redesigned after the hero, to tell the service's story in order: the brand book first, then the content strategy, then what to publish and when, then managing the person's past digital footprint, so that they can show the world the value they give. He approved two concepts: one for the desktop, and one for the phone, designed on its own rather than the desktop's sections stacked.

So everything below the hero is part of the same painting. That raises, for the whole page, the three problems ADR-0053 met:

- Fluent's theme tokens can't give a sky that is the same in light and dark.
- `makeStyles` can't run in a server component.
- The layout needs CSS a hook gives badly: canvases that cover a section, `backdrop-filter` over painted clouds, scroll-snap rows on a phone.

## Decision

1. **The page below the hero is one sky passing through a day.** How it works is the morning; then noon over the brand book (`#brand-book`), the afternoon over the strategy (`#strategy`), golden hour over the rhythm (`#rhythm`), dusk over the footprint (`#footprint`), night over the values (`#values`), privacy (`#privacy`) and the questions (`#faq`), and dawn over the first step (`#start`). Each band's colours are its CSS background, and each starts on the colour the band above ends on, so two bands never meet on a seam. No cloud crosses a band's bottom edge.
2. **It is drawn on the server.** How it works is `modules/landing/ui/home-steps.tsx`, with its sky from `domain/steps-scene.ts`. The rest is `ui/home-story.tsx`, with each band's clouds, stars and glows from the seeded geometry of `domain/day-sky.ts` and its pictures from `ui/story-art.tsx`. Every cloud is painted by the hero's own painter (`CloudBody`), in the light of its time of day (`CLOUD_LIGHT`), with the hero's paint filters under the page's own ids. Only the install button (`story-install.tsx`) and the phone's dock (`home-dock.tsx`) run in the browser.
3. **Three CSS Modules style the page**, in the hero's colours, the same in light and dark: `home-hero.module.css`, `home-steps.module.css` and `home-story.module.css`. Everything else on xomoni.com keeps ADR-0019, and another module needs its own decision.
4. **The phone has its own layout**, under the hero's own phone condition (up to 759 px wide, or a tablet held upright up to 1099 px), so all three modules change together:
   - The hero puts its question first, then the door and the traveller, then its words and buttons on a glass card, then the four questions two by two, so the scene and the call to action are on the first screen.
   - How it works is a vertical dotted path, the stairs turned into a trail.
   - Each chapter shows its picture first, then a few words, then one thing to touch. Each band has two canvases, `wide` and `narrow`, because a phone is not a narrow window onto the wide picture.
   - Rows of cards (the brand book's parts, an example week's posts, the tools) scroll sideways and snap. Each row can take keyboard focus.
   - A dock holds the hero's call to action at the bottom of the screen. It steps aside while one of the page's own calls to action, or the footer, is on screen.
5. **The hero's near clouds hang over How it works.** The hero clips only its top and sides, and stacks above the section. The stairs, their light and the door's halo fade out just above the hero's edge.
6. **Nothing below the hero moves.** Those bands have no pause control of their own, so their clouds and stars hold still (WCAG 2.2.2). The clouds that hang over How it works are the hero's, and they stop with the hero's *Pause motion*.
7. **The words keep their contrast and their truth.** Every word sits at WCAG AA, on frosted glass that is near-opaque where a browser can't blur. Every status, the brand book's two required lines (ADR-0052), the safety rules, the default pace, the risk, what is kept where, and the questions come from the same sources as before (`content.ts`, `domain/`). With the brand book's switch off, nothing says it is open. The examples (an archetype, values, pillars, a week of posts, a preview) are labelled as examples.

## Consequences

- The home page reads as one picture and one story, from the question in the hero to the door again at dawn.
- The page's colours are not themeable, and a palette change must repaint all three modules.
- The hero's layout depends on what comes after it: whatever follows the hero must start with sky at the top. The home page is the only page with the hero.
- The folded parts (*How it works on X* and *Safety on X*, `#safety`) keep their words, but a reader opens them to read them.
- The header's links follow the story: How it works, Brand book, Content, Footprint, Privacy.

## Alternatives considered

- **Keep the sections below How it works on Fluent:** the page would change look halfway down, and the story would lose its order.
- **One layout for every width, the desktop's stacked on a phone:** that is what the founder rejected. It put long walls of words before each picture, and cards on top of the pictures.
- **Let the bands' clouds drift with a pause control of their own:** a second control for the same sky. Still clouds keep the page cheap and need none.
