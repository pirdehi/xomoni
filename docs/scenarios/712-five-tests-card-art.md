---
task: 712
title: 'The five tests’ cards in Sky material: a picture in each card'
crud: none (the pictures and the mark only show the tests' state: nothing is saved)
---

# The five tests' cards in Sky material

My Discovery's five tests (`/brand/tests/v2`, #617) get the cards the four tests' page got in #690, at the founder's request of 2026-12-14: each card carries a painted picture beside its text, 232 × 236 on a computer and a 140-high band above the text on a narrow card. Personality has the five rays, values and the why the path and star, strengths and career the map, archetype and shadow the ticking dial, each the picture of the test it grew from; brand perception, other people's view, has a new one, the mirror: a door-shaped mirror the traveller looks into, three people appearing in it in turn while a light glints across the glass. The titles lose their numbers. The sun's mark sits beside the next test's title: _Start here_ before any test, _Your next test_ after, on the first test whose take isn't finished; its _Start_ or _Continue_ is the page's one primary action, and every other card's is secondary.

The pictures are decoration: hidden from screen readers, drawn by the server as inline SVG (no request, no image file), still for a person who asks for less motion (the mirror then holds all three people). They change nothing a person has stored. The tests run against the local stack with the synthetic seed's made-up five tests:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-712
```

## S712-01 · happy

- Given a person who agreed to the brand book and the five tests, before any test
- When they open My Discovery's five tests
- Then each card shows its title without a number and its picture on the right of its text, 232 wide: the rays, the
  path, the map, the dial and the mirror, in the tests' order, the mirror with its three people
- And personality is marked Start here, and its Start is the page's only primary action
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-02 · happy

- Given a person who finished personality's basic level
- When they open the five tests
- Then values and the why is Your next test, its Start the only primary action
- And personality has no mark, and its Open is secondary
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-03 · happy

- Given a person on the five tests, before any test
- When the page has opened
- Then every card's picture moves
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-04 · invalid

- Given a person who finished values and the why, the second test, before the first
- When they open the five tests
- Then personality is Your next test, its Start the only primary, and values and the why reads Basic done
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-05 · invalid

- Given a person on the five tests, before any test
- When they press each card's picture
- Then they stay on the overview, and every test is still not started
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-06 · invalid

- Given a person who finished personality and began values and the why
- When they open the five tests
- Then values and the why is Your next test, its Continue the only primary action
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-07 · error

- Given a person on the five tests whose browser can't load the site's fonts
- When the page opens again
- Then every card still shows its picture, and nothing is wider than the screen
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-08 · error

- Given a signed-in person whose browser is slow to run the page's scripts
- When the five tests are asked of the server
- Then the page it sends already holds each card's picture and Start here on personality: nothing waits on a script to
  draw them
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-09 · error

- Given a person on the five tests whose browser loads no image
- When the page opens again
- Then every picture still shows, as it is drawn in the page itself
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-10 · security

- Given a person on the five tests
- When the page opens again
- Then no picture holds an image, a link or a url() outside itself, no request went to another site, and no cookie,
  local storage or session storage was added
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-11 · security

- Given a person on the five tests
- When the pictures are read
- Then each is hidden from screen readers and holds no link, no button, no text and nothing the keyboard can reach
- And the page's accessibility tree has no image in it
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-12 · security

- Given a visitor who isn't signed in
- When they open /brand/tests/v2
- Then they are sent to sign in, and see no card and no picture
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-13 · empty

- Given a person who agreed to the brand book but not yet to the five tests
- When they open the five tests
- Then the page asks for their agreement first, with no card and no picture
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-14 · empty

- Given a person who finished the basic level of all five tests
- When they open the five tests
- Then each reads Basic done, no test is marked, and no action is primary: the next step is elsewhere
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-15 · cancel

- Given a person who answered personality's first statement
- When they choose Save and finish later
- Then the five tests open with personality marked Your next test, its Continue the only primary
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-16 · cancel

- Given a person before any test
- When they open personality's introduction and go back to their tests without starting
- Then personality is still marked Start here, its Start the only primary
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-17 · a11y

- Given a person on the five tests, in light and then in dark
- When the page is checked
- Then there is no serious accessibility violation
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-18 · a11y

- Given a person whose system asks for less motion
- When they open the five tests
- Then no picture moves, and the mirror holds all three people at once
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-19 · browser

- Given a person on a phone, 390 × 844, before any test
- When they open the five tests
- Then each card's picture is a band 140 high above its title, and nothing is wider than the screen
- And tapping personality's Start opens its introduction
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts

## S712-20 · persistence

- Given a person who finished personality
- When they reload the five tests, and open them in a second tab
- Then each time values and the why is Your next test, its Start the only primary
- Test: apps/web/e2e/brand-tests-v2-cards.spec.ts
