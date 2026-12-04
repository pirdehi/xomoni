# ADR-0055: How it works is painted too: the hero's sky carried into the home page's second section, a second CSS Module

- Status: Accepted
- Date: 2026-12-04

## Context

[ADR-0053](0053-the-home-hero-is-a-painting.md) made the home page's hero a painting, drawn on the server and styled by one CSS Module. It said that module was the only one on xomoni.com, and that another would need its own decision.

On 2026-12-04 the founder asked for the second section, *How it works*, to be designed after the hero (#577):

- The near clouds that the hero's bottom edge cut off should carry on over the top of the second section.
- The second section should take the hero's colours.
- It should have no stairs and no door.
- The four steps should stand on glass cards, one step per card.

So the second section is part of the same painting: its sky has to meet the hero's without a seam, and its glass has to blur painted clouds. That raises the same three problems ADR-0053 met:

- Fluent's theme tokens can't give a sky that is the same in light and dark.
- `makeStyles` can't run in a server component.
- The layout needs CSS a hook gives badly: container query units for a canvas that covers the section, and `backdrop-filter` over the painted clouds.

## Decision

1. **How it works is a server component**, `modules/landing/ui/home-steps.tsx`. Its sky is drawn from a seeded geometry in `domain/steps-scene.ts`, with the hero's own cloud painter (`CloudLayer`) and paint filters (`PaintFilters`). The section draws those filters under its own `steps-` ids, so it stands on its own definitions. The section has no client code.
2. **It is styled by a second CSS Module**, `modules/landing/ui/home-steps.module.css`, in the hero's colours, the same in light and dark.
   - Its top edge takes the colours of the hero's sky along the hero's bottom edge.
   - Its bottom fades into Fluent's page background (`--colorNeutralBackground1`), so it meets the themed sections below in either theme.
3. **The hero's near clouds hang over the section.**
   - The hero no longer clips its bottom edge. It clips its top and sides with `clip-path` and `overflow-x: clip`, and stacks above the section.
   - The stairs, their light and the door's halo fade out just above the hero's edge, so they never reach over it.
   - The paper's grain hangs with the clouds and fades out as the section's own grain fades in.
4. **Nothing in the section moves.** It has no pause control of its own, so its clouds hold still (WCAG 2.2.2). Only a card lifts under the pointer, and not with *reduce motion* on. The clouds that hang over it are the hero's, and they stop with the hero's *Pause motion*.
5. **The glass keeps its contrast.** Every word sits on frosted glass at WCAG AA. Where a browser can't blur behind an element, the card is near-opaque instead.

The two CSS Modules are the only ones on xomoni.com. Everything else keeps ADR-0019, and a third module needs its own decision.

## Consequences

- The hero and How it works read as one picture: the clouds that crossed the seam are no longer cut off.
- The section's colours, like the hero's, are not themeable, and a palette change must repaint both.
- The hero's layout now depends on what comes after it: whatever follows the hero must start with sky at the top, or be painted over by the hanging clouds. The home page is the only page with the hero.

## Alternatives considered

- **Keep How it works on Fluent, with a cloud band at its top:** the band could never line up with the hero's own clouds, so the cut would only move.
- **Draw the hanging part of the hero's clouds a second time in the section:** the hero's canvas scales with the hero's height, which the section can't know, so the halves would not meet.
- **Let the section's clouds drift with a pause control of their own:** a second control for the same sky. Still clouds keep the section cheap and need none.
