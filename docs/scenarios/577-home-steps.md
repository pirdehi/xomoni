---
task: 577
title: "Home page, second section: How it works in the hero's sky, on glass cards"
---

# The home page's second section: How it works in the hero's sky

The home page's second section as the founder asked for it on 2026-12-04 (#577): the hero's painted sky carries on below the hero, and the near clouds that the hero's bottom edge used to cut off now hang over the top of the section. There are no stairs and no door here: the stairs and their light fade out just above the hero's edge. Under the heading _From who you are to what you post, in four steps._, the service's four steps (Discover, Design, Plan, Grow) stand on glass cards, one step per card. Each card shows the step's emblem in a medallion lit like the hero's doorway, its number, title and words, and where it stands. On a wide screen each card stands a little higher than the one before it. Nothing in the section moves except a card lifting under the pointer.

The section is static markup from the server. The end-to-end build has the brand book switched on (`BRAND_BOOK=on`). The section with the switch off is proven by the unit tests in `apps/web/src/modules/landing/ui/home-steps.test.tsx` and `home-page.test.tsx`: the first three steps _Opening soon_, and the coach opening with the brand book.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-577
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S577-01 · happy

- Given a visitor on a computer, with the brand book switched on
- When they open xomoni.com and look below the hero
- Then How it works says From who you are to what you post, in four steps, and that Xomoni starts with you
- And four glass cards show Discover, Design and Plan as Available now, and Grow as Coming next
- And Grow's card says the brand coach is available now
- Test: apps/web/e2e/home-steps.spec.ts

## S577-02 · happy

- Given a visitor on a computer
- When they open xomoni.com
- Then the hero's near clouds hang below its bottom edge, over the top of How it works, uncut
- And the stairs and their light fade out above that edge instead of reaching over it
- Test: apps/web/e2e/home-steps.spec.ts

## S577-03 · happy

- Given a visitor on a wide screen
- When they reach How it works
- Then the four cards climb from left to right, each a little higher than the one before
- Test: apps/web/e2e/home-steps.spec.ts

## S577-04 · invalid

- Given a visitor following an older link to xomoni.com/#brand
- When the page opens
- Then How it works's heading is in view, below the header
- Test: apps/web/e2e/home-steps.spec.ts

## S577-05 · invalid

- Given a visitor in a short window, 1280 by 600
- When they open xomoni.com
- Then the clouds hanging from the hero end above How it works's words
- And the page doesn't scroll sideways
- Test: apps/web/e2e/home-steps.spec.ts

## S577-06 · invalid

- Given a visitor in a window 900 pixels wide, between a phone and a wide screen
- When they reach How it works
- Then the cards stand two by two, level with each other, and don't climb
- And the page doesn't scroll sideways
- Test: apps/web/e2e/home-steps.spec.ts

## S577-07 · error

- Given the site's fonts fail to load
- When a visitor opens xomoni.com
- Then How it works shows in the fallback fonts, with all four steps
- Test: apps/web/e2e/home-steps.spec.ts

## S577-08 · error

- Given the site's scripts fail to load
- When a visitor opens xomoni.com
- Then How it works is all there as the server sent it, its sky painted and the hero's clouds hanging over it
- Test: apps/web/e2e/home-steps.spec.ts

## S577-09 · error

- Given the accounts service is unreachable
- When a visitor opens xomoni.com
- Then How it works shows in full, with Grow's coach line
- Test: apps/web/e2e/home-steps.spec.ts

## S577-10 · security

- Given a visitor on xomoni.com
- When they scroll down to How it works
- Then the page asks no other host for anything: the sky is drawn from the page itself
- Test: apps/web/e2e/home-steps.spec.ts

## S577-11 · security

- Given the page as the server sends it
- When it is read before any script runs
- Then How it works is in it as static markup, with four cards and their statuses
- And it has no script, no event handler and no javascript: link
- Test: apps/web/e2e/home-steps.spec.ts

## S577-12 · security

- Given a visitor on xomoni.com
- When they reach How it works and point at a card
- Then nothing in the section can take the focus, its sky is hidden from screen readers
- And nothing is stored in the browser
- Test: apps/web/e2e/home-steps.spec.ts

## S577-13 · empty

- Given a visitor with JavaScript turned off
- When they open xomoni.com
- Then How it works shows every step and where it stands
- Test: apps/web/e2e/home-steps.spec.ts

## S577-14 · empty

- Given a visitor on a first visit, signed out
- When they reach How it works
- Then the steps say where each stands, with no link in the section and no request to sign in
- Test: apps/web/e2e/home-steps.spec.ts

## S577-15 · cancel

- Given a visitor on xomoni.com, with the hero's motion running
- When they press Pause motion
- Then the clouds hanging over How it works stop, and nothing in the section itself was moving
- And pressing it again starts the motion again
- Test: apps/web/e2e/home-steps.spec.ts

## S577-16 · cancel

- Given a visitor at How it works
- When they point at a card and then move the pointer away
- Then the card lifts, and settles back where it was
- Test: apps/web/e2e/home-steps.spec.ts

## S577-17 · a11y

- Given a visitor using a screen reader
- When they reach How it works
- Then they hear one region named by its heading, the list How Xomoni works, step by step, and four steps by title
- And the emblems are hidden from them as decoration
- Test: apps/web/e2e/home-steps.spec.ts

## S577-18 · a11y

- Given a visitor at xomoni.com/#how
- When the page is checked in light mode and in dark
- Then it has no serious accessibility violation
- Test: apps/web/e2e/home-steps.spec.ts

## S577-19 · browser

- Given a visitor on a phone, 390 pixels wide
- When they scroll past the hero
- Then the hero's clouds still hang over the seam, the cards stand one under another
- And the page doesn't scroll sideways
- Test: apps/web/e2e/home-steps.spec.ts

## S577-20 · persistence

- Given a visitor at xomoni.com/#how
- When they reload the page
- Then How it works is in view again, and its sky is painted exactly as before
- Test: apps/web/e2e/home-steps.spec.ts
