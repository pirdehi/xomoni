---
task: 571
title: 'The home page hero: the threshold scene'
---

# The home page's hero: the threshold scene

The home page's first section as the founder approved it on 2026-12-04 (#571): on the right, stairs rise to an arched door standing in the sky, with warm light inside it, and a traveller climbs them, a man in a camel trench coat with a brick-red scarf blowing in the wind, his hands crossed behind his back (redrawn as the founder approved on 2026-12-05, #595); clouds drift in three depths, the door's light breathes and dust rises in it. On the left, the four questions every personal brand begins with take turns, each rising out of a cloud and dissolving back into it: _Who am I?_, _What's my purpose?_, _What are my core values?_, _What's my legacy?_ Under them, what Xomoni does about them and the calls to action; along the bottom, the four questions in a row with the current one marked. At the top, the site's header has no bar: a deeper sky behind the logo, its links in a glass pill, and the hero's way in as an orange pill beside _Sign in_. Once the page scrolls, all the way down, it is a bar of smoked glass, in light and dark alike (#612).

The scene is static markup from the server; only the question cycle and the pause control run in the browser. Nothing moves until the page can stop it, and everything stops off screen, in a hidden tab, under `prefers-reduced-motion` (where the questions only cross-fade) and with _Pause motion_ (WCAG 2.2.2). The page's one h1 reads the four questions once; the moving letters are hidden from screen readers.

The end-to-end build has the brand book switched on (`BRAND_BOOK=on`), and the home page is static: the server reads the switch from its environment, never from a request, so the tests' cookie can't turn it off here. The hero with the switch off (_Create your account_, _Xomoni's brand book will help you answer them_, _Your brand book opens soon, and the content help comes after it._, and no link into the brand book) is proven by the unit tests in `apps/web/src/modules/landing/ui/home-hero.test.tsx` and `home-page.test.tsx`.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-571
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S571-01 · happy

- Given a visitor on a computer, with the brand book switched on
- When they open xomoni.com
- Then the hero says Personal branding · Your brand book first, and asks Who am I? in large letters
- And it says every personal brand begins with these four questions and Xomoni helps answer them, step by step
- And it offers Get your brand book and See how it works, with how long the brand book takes under them
- And the scene shows the door, the stairs and the traveller, and the four questions run along the bottom, the first
  marked
- Test: apps/web/e2e/home-hero.spec.ts

## S571-02 · happy

- Given a visitor watching the hero
- When the first question has had its turn
- Then it dissolves and What's my purpose? rises in its place, and the bottom row marks the second question
- And then What are my core values?, What's my legacy?, and Who am I? again
- Test: apps/web/e2e/home-hero.spec.ts

## S571-03 · happy

- Given a visitor on the home page
- When they press Get your brand book in the hero
- Then the sign-up page opens, keeping the start of the brand book for after: /signup?next=%2Fbrand%2Fstart
- Test: apps/web/e2e/home-hero.spec.ts

## S571-04 · happy

- Given a visitor on the home page
- When they press See how it works
- Then the page scrolls to How it works, its heading clear of the header
- And the header, past the hero, is a bar of smoked glass
- Test: apps/web/e2e/home-hero.spec.ts

## S571-05 · happy

- Given a visitor at the top of the home page
- When they look at the header over the hero
- Then it has no bar: How it works, Services (a menu of the services, since #638), Privacy, GitHub and Install sit
  in a glass pill, each to its usual page
- And Sign in and an orange Get your brand book lead to sign-in and sign-up
- And once they scroll a little, the header becomes a bar of smoked glass
- Test: apps/web/e2e/home-hero.spec.ts

## S571-06 · invalid

- Given a visitor who opens the home page from a link with a referral, a campaign and an unknown fragment
- When the page loads
- Then the hero is the same, with the same calls to action, and the questions take turns
- Test: apps/web/e2e/home-hero.spec.ts

## S571-07 · invalid

- Given a visitor on a computer with a short window, 1280 × 600
- When they open the home page
- Then the hero grows to fit its words: the bottom row stays below the calls to action, and nothing overlaps
- Test: apps/web/e2e/home-hero.spec.ts

## S571-08 · invalid

- Given a visitor on the home page
- When they press Pause motion five times quickly
- Then the hero ends paused, the button pressed, with a question fully shown, never half dissolved
- Test: apps/web/e2e/home-hero.spec.ts

## S571-09 · error

- Given a visitor whose browser fails to load the hero's fonts
- When they open the home page
- Then the questions and words show in the fallback fonts, the h1 is the same, and the questions still take turns
- Test: apps/web/e2e/home-hero.spec.ts

## S571-10 · error

- Given a visitor whose browser fails to load the site's scripts
- When they open the home page
- Then the hero the server sent is all there: the first question, the words, the scene and both calls to action
- And nothing in it moves, since nothing could stop it
- Test: apps/web/e2e/home-hero.spec.ts

## S571-11 · error

- Given a visitor while Xomoni's accounts service is unreachable
- When they open the home page
- Then the hero shows in full and its questions take turns, and the header still offers Sign in
- Test: apps/web/e2e/home-hero.spec.ts

## S571-12 · security

- Given a visitor opening the home page
- When the hero loads and its questions take a turn
- Then no request goes to Google Fonts or any font, image or other host: the fonts come from xomoni.com
- Test: apps/web/e2e/home-hero.spec.ts

## S571-13 · security

- Given the site's Content-Security-Policy
- When the hero loads, its questions take a turn, and the visitor pauses and resumes it
- Then nothing is blocked by the policy, and the page runs only xomoni.com's own scripts
- Test: apps/web/e2e/home-hero.spec.ts

## S571-14 · security

- Given a visitor on the home page
- When they look at the hero's and the header's links
- Then every one stays on xomoni.com, and nothing in the scene can be focused or followed
- And the hero keeps nothing in the browser: no cookie, local or session storage
- Test: apps/web/e2e/home-hero.spec.ts

## S571-15 · empty

- Given a first-time visitor, before any script runs
- When the server's page arrives
- Then it already shows the first question, Who am I?, with its h1 and the calls to action, so nothing is blank
- Test: apps/web/e2e/home-hero.spec.ts

## S571-16 · empty

- Given a visitor with JavaScript turned off
- When they open the home page
- Then the hero shows its first question and both calls to action, and nothing moves: no cloud drifts
- Test: apps/web/e2e/home-hero.spec.ts

## S571-17 · cancel

- Given a visitor watching the hero
- When they press Pause motion
- Then the questions stop on the one shown, the clouds, the light and the dust stop, and the button is pressed
- And when they press it again, everything moves on, and the next question comes once its turn is up
- Test: apps/web/e2e/home-hero.spec.ts

## S571-18 · cancel

- Given a visitor on the home page
- When they scroll the hero out of view, or switch to another tab
- Then its motion stops, and starts again when the hero is back in view, or the tab is visible again
- Test: apps/web/e2e/home-hero.spec.ts

## S571-19 · a11y

- Given a visitor using only the keyboard
- When they tab into the hero
- Then Pause motion comes first, before the words that move: Space pauses and Enter resumes
- And then Get your brand book and See how it works
- And the page has one h1, read as the four questions, once, with the moving letters hidden from screen readers
- Test: apps/web/e2e/home-hero.spec.ts

## S571-20 · a11y

- Given a visitor on the home page, in light mode and in dark
- When the hero is moving, and once it is paused
- Then axe finds no serious accessibility violation, colour contrast included
- Test: apps/web/e2e/home-hero.spec.ts

## S571-21 · a11y

- Given a visitor whose system asks for reduced motion
- When they open the home page
- Then no cloud drifts, the door's light doesn't breathe, and no dust rises
- And the questions still change, only cross-fading, with no blur and no movement
- Test: apps/web/e2e/home-hero.spec.ts

## S571-22 · browser

- Given a visitor on a phone, 390 × 844, and on a narrow one, 360 wide
- When they open the home page
- Then the question comes first, then the scene, then the words and the calls to action on a glass card, then the
  four questions two by two, and nothing scrolls sideways
- And the header's menu still opens with every link
- Test: apps/web/e2e/home-hero.spec.ts

## S571-23 · browser

- Given a visitor whose browser has no Web Animations
- When the first question has had its turn
- Then the next one is shown, without the dissolve
- Test: apps/web/e2e/home-hero.spec.ts

## S571-24 · persistence

- Given a visitor who paused the hero
- When they reload the page
- Then the hero opens at its first question and moves again: nothing about the pause is kept in the browser
- And when they pause it, go to sign-up and come Back, it is as they left it: paused, on the same question, until
  they press the button again
- Test: apps/web/e2e/home-hero.spec.ts

## S571-25 · happy

- Given a visitor while the brand book is switched off
- When they open the home page
- Then the hero says Xomoni's brand book will help them answer the four questions, offers Create your account and
  See how it works, and says the brand book opens soon, and nothing leads into it
- Manual: the end-to-end build has the brand book on and the home page is static, so no browser test can turn it off;
  the unit tests in apps/web/src/modules/landing/ui/home-hero.test.tsx and home-page.test.tsx prove it

## S571-26 · happy

- Given a visitor on a computer, then on a phone, with the system in light mode, then in dark mode
- When they open the home page and scroll from the top to the footer
- Then at the top the header has no bar: a deeper sky lies behind the logo, deeper on the computer than on the
  phone, and its letters are cream on it
- And from the first scroll to the footer it is a bar of the painting's smoked glass, never the theme's own bar, with the
  section links, Sign in and the menu button in cream, each reading at 4.5:1 or more even with white behind the glass
- Test: apps/web/e2e/home-hero.spec.ts

## S571-27 · happy

- Given a visitor who opens a link to one of the home page's sections, /#privacy
- When the page lands on it
- Then the header is the smoked glass at once
- And back at the top, it is clear again, with the deeper sky behind the logo
- Test: apps/web/e2e/home-hero.spec.ts
