---
task: 577
title: 'Home page redesign: the story in one sky, on desktop and phone'
---

# The home page redesign: the story in one sky

The home page as the founder approved it on 2026-12-05 (#577): the hero, then How it works in the hero's sky, then the story through a day's sky. Under the heading _From who you are to what the world sees._, four glass cards tell the service's steps (Your brand book, Your content strategy, Your publishing rhythm, Your digital footprint), each with where it stands, and a fifth, _Your values, in the world_, says where they lead; each card's title links to its chapter. The chapters follow in that order: the brand book (`#brand-book`), with its layers and the two lines it must always carry; the content strategy (`#strategy`); the publishing rhythm (`#rhythm`), with an example week; and the digital footprint (`#footprint`, also reached by the older `#tools`, `#what` and `#places`), with the tools, the install button, the risk and two folds, _How it works on X_ and _Safety on X_ (`#safety`). Then why Xomoni exists (`#values`), privacy (`#privacy`), the questions (`#faq`, each a fold) and the first step (`#start`). Nothing in these bands moves.

On a phone, the hero shows the question, then the door scene, then the words and the way in on a glass card, so the scene and the way in are on the first screen. How it works becomes a dotted path down the left, each chapter shows its picture first, the brand book's layers, the example posts and the tools are rows that scroll sideways and snap, and a dock at the bottom of the screen holds the way in whenever neither the hero's buttons, the first step's buttons nor the footer is on screen.

The page is static markup from the server; only the hero's question cycle, the install button and the dock run in the browser. The end-to-end build has the brand book switched on (`BRAND_BOOK=on`). The page with the switch off, where the brand book and the strategy say _Opening soon_, the brand coach opens with the brand book and nothing says the brand book is available, is proven by the unit tests in `apps/web/src/modules/landing/ui/home-steps.test.tsx`, `home-story.test.tsx` and `home-page.test.tsx`.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-577
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S577-01 · happy

- Given a visitor on a computer, with the brand book switched on
- When they open xomoni.com and read down the page
- Then How it works comes first, then the brand book, the content strategy, the publishing rhythm and the digital
  footprint, then the values, privacy, the questions and the first step
- And How it works' cards say the brand book and the strategy are Available now, the rhythm Coming next with the brand
  coach available now, the footprint Available on X today, and Your values, in the world has no status
- And each chapter says the same, and the footprint has the risk with Read the risks and Get the extension to /install
- Test: apps/web/e2e/home-steps.spec.ts

## S577-02 · happy

- Given a visitor at How it works
- When they press a card's title
- Then the page scrolls to that step's chapter, its heading clear of the header, and Your values, in the world leads to
  why Xomoni exists
- Test: apps/web/e2e/home-steps.spec.ts

## S577-03 · happy

- Given a visitor on a phone, 390 by 844
- When they open xomoni.com
- Then the first screen shows the question, the door with its stairs and the traveller, and Get your brand book whole,
  without scrolling
- Test: apps/web/e2e/home-steps.spec.ts

## S577-04 · invalid

- Given a visitor in a window 360, 390, 768 or 1440 pixels wide
- When they open xomoni.com
- Then the page doesn't scroll sideways at any of those widths
- Test: apps/web/e2e/home-steps.spec.ts

## S577-05 · invalid

- Given a visitor following an older link to xomoni.com/#brand, /#tools, /#what, /#places or /#safety
- When the page opens
- Then #brand lands on How it works, the next three on the digital footprint, and #safety on the Safety on X fold,
  still closed, each heading clear of the header
- Test: apps/web/e2e/home-steps.spec.ts

## S577-06 · invalid

- Given a visitor on a phone, at a row wider than the screen: the brand book's layers, the example week or the tools
- When they scroll it sideways
- Then the row scrolls and comes to rest with a card at its edge, and the page itself never moves sideways
- Test: apps/web/e2e/home-steps.spec.ts

## S577-07 · error

- Given the site's scripts fail to load
- When a visitor opens xomoni.com
- Then every section is there as the server sent it, Safety on X still opens, and no dock appears
- Test: apps/web/e2e/home-steps.spec.ts

## S577-08 · error

- Given the accounts service is unreachable
- When a visitor opens xomoni.com
- Then the whole story shows, the header offers Sign in, and Get your brand book in the brand book's chapter and in the
  first step still leads to sign-up
- Test: apps/web/e2e/home-steps.spec.ts

## S577-09 · error

- Given the site's fonts fail to load
- When a visitor opens xomoni.com
- Then How it works and every chapter show in the fallback fonts, and the page doesn't scroll sideways
- Test: apps/web/e2e/home-steps.spec.ts

## S577-10 · security

- Given the page as the server sends it
- When it is read before any script runs
- Then How it works and every section of the story are in it as static markup, with the four steps' statuses
- And none of it has a script, an event handler or a javascript: link, and the dock is there hidden and inert
- Test: apps/web/e2e/home-steps.spec.ts

## S577-11 · security

- Given a visitor reading the whole page
- When they open every fold and every question and scroll to the footer
- Then the page asks no other host for anything, and every link in How it works and the story stays on xomoni.com
- Test: apps/web/e2e/home-steps.spec.ts

## S577-12 · security

- Given a visitor at the brand book's chapter, signed out
- When they read it before signing up
- Then it lists the book's four layers, says Brand insight, not a diagnosis. For people 18 and over., and how the
  answers are kept and sent to Z.ai
- And How your brand data is kept opens the privacy policy at If you use the brand book
- Test: apps/web/e2e/home-steps.spec.ts

## S577-13 · empty

- Given a visitor with JavaScript turned off
- When they open xomoni.com
- Then every section and card is there, a question opens with its answer, Get the extension leads to /install, and no
  dock appears
- Test: apps/web/e2e/home-steps.spec.ts

## S577-14 · empty

- Given a visitor on a first visit, signed out
- When they read privacy and the first step
- Then privacy lists what stays on their computer, what is synced when they sign in and what the brand book keeps,
  with no Opening soon, and says an account is optional for the tools for X
- And the first step offers Sign in, and reading the page stores no cookie and nothing in the browser
- Test: apps/web/e2e/home-steps.spec.ts

## S577-15 · cancel

- Given a visitor at the digital footprint's chapter
- When they open Safety on X, then press it again
- Then it shows what Xomoni always and never does on X and its default pace, then folds away again
- And How it works on X stays folded
- Test: apps/web/e2e/home-steps.spec.ts

## S577-16 · cancel

- Given a visitor on a phone, at the top of the page with the hero's buttons on screen
- When they scroll down past the hero, on to the first step's buttons and the footer, then back up
- Then the dock appears with Get your brand book once the hero's buttons are gone, steps aside while the first step's
  buttons or the footer are on screen, comes back above them, and leaves again at the hero
- Test: apps/web/e2e/home-steps.spec.ts

## S577-17 · a11y

- Given a visitor on an upright tablet using the keyboard
- When they reach a question and press Enter, then Space, and tab on from the brand book's way in
- Then the question opens and closes again, and Tab reaches the row of the brand book's layers, which the arrow keys
  scroll sideways
- Test: apps/web/e2e/home-steps.spec.ts

## S577-18 · a11y

- Given the home page on a computer, and on a phone with the dock shown
- When it is checked in light mode and in dark
- Then it has no serious or critical accessibility violation
- Test: apps/web/e2e/home-steps.spec.ts

## S577-19 · browser

- Given a visitor on an iPhone that asks for reduced motion
- When they read down the page
- Then How it works is a dotted path with the cards one under another, and the brand book, the strategy and the
  footprint each show their picture above their heading
- And nothing in How it works or the story moves, the hero's clouds stand still, and the footprint offers Send to my
  computer in place of the install button
- Test: apps/web/e2e/home-steps.spec.ts

## S577-20 · persistence

- Given a visitor at xomoni.com/#footprint who opened Safety on X
- When they reload the page
- Then the address still ends in /#footprint, the page is back where they were, at Safety on X, which is folded
  again, and nothing was kept in the browser
- Test: apps/web/e2e/home-steps.spec.ts
