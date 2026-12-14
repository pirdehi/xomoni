---
task: 690
title: 'The tests’ cards in Sky material: a picture in each card'
crud: none (the pictures and the mark only show the tests' state: nothing is saved)
---

# The tests' cards in Sky material

My Discovery's four cards (#541), redrawn in Sky material (ADR-0064) as the founder approved on 2026-12-13 on the design canvas's Final picks: each card carries a painted picture beside its text, 232 × 236 on a computer and a 140-high band above the text on a narrow card. The archetypes have the ticking dial of the twelve signs, the trait inventory the five rays of a rising sun, the values a path under a star at dusk, and the professional questionnaire a folded map whose route draws itself. The titles lose their numbers. The sun's mark sits beside the next test's title: _Start here_ before any test, _Your next test_ after, on the first test not done (a retake under way counts as not done). Its _Start_ or _Continue_ is the page's one primary action; every other card's actions are secondary, and once all four are done the interview's link is the only primary. The note before the first test has the wondering traveller beside it.

The pictures are decoration: hidden from screen readers, drawn by the server as inline SVG (no request, no image file), still for a person who asks for less motion. Their paper grain is one noise image laid over them, not a filter on their moving parts (#706). They change nothing a person has stored. The tests run against the local stack with the synthetic seed's made-up tests:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-690
```

## S690-01 · happy

- Given a person who has agreed to the brand book's terms, before any test
- When they open their tests
- Then each of the four cards shows its title without a number and its picture on the right of its text, 232 wide: the
  dial, the rays, the path and the map, in the tests' order
- And the archetypes' card is marked Start here, and its Start is the page's only primary action
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-02 · happy

- Given a person who has finished the archetypes
- When they come back to their tests
- Then the trait inventory is marked Your next test, its Start the only primary action
- And the archetypes' card has no mark, and its See results is secondary
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-03 · happy

- Given a person on their tests, before any test
- When the page has opened
- Then every card's picture moves, and so does the wondering traveller beside the note
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-04 · invalid

- Given a person who finished the trait inventory, the second test, before the first
- When they come back to their tests
- Then the mark is on the archetypes, Your next test, its Start the only primary, and the trait inventory reads Done
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-05 · invalid

- Given a person on their tests, before any test
- When they press each card's picture
- Then they stay on their tests, and every test is still not started
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-06 · invalid

- Given a person who finished the archetypes and began a retake of them
- When they come back to their tests
- Then the archetypes are Your next test again, their Continue the only primary, and their See results secondary
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-07 · error

- Given a person on their tests whose browser can't load the site's fonts
- When the page opens again
- Then every card still shows its picture, and nothing is wider than the screen
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-08 · error

- Given a signed-in person whose browser is slow to run the page's scripts
- When their tests are asked of the server
- Then the page it sends already holds each card's picture, the wondering traveller, and Start here on the archetypes:
  nothing waits on a script to draw them
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-09 · error

- Given a person on their tests whose browser loads no image
- When the page opens again
- Then every picture still shows, as it is drawn in the page itself
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-10 · security

- Given a person on their tests
- When the page opens again and its pictures move for a while
- Then no picture holds an image, a link or a url() outside itself, no request went to another site, and no cookie,
  local storage or session storage was added
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-11 · security

- Given a person on their tests
- When the pictures are read
- Then each is hidden from screen readers and holds no link, no button, no text and nothing the keyboard can reach
- And the page's accessibility tree has no image in it
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-12 · security

- Given a visitor who isn't signed in
- When they open /brand/tests
- Then they are sent to sign in, and see no card and no picture
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-13 · empty

- Given a person before any test
- When they open their tests
- Then the note You haven't started a test yet has the wondering traveller on its left, hidden from screen readers
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-14 · empty

- Given a signed-in person who hasn't agreed to the brand book's terms
- When they open their tests
- Then they are led to the start page, with no card and no picture
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-15 · cancel

- Given a person who finished the archetypes
- When they press Retake on the archetypes and then Cancel
- Then the dialog closes, and the trait inventory is still Your next test, its Start the only primary
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-16 · cancel

- Given a person who answered two of the archetypes' statements
- When they choose Save and finish later
- Then their tests open with the archetypes marked Your next test, their Continue the only primary, and no note
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-17 · a11y

- Given a person on their tests, in light and then in dark
- When the page is checked
- Then there is no serious accessibility violation
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-18 · a11y

- Given a person whose system asks for less motion
- When they open their tests
- Then no picture moves, nor the wondering traveller, and the map's light rests so that its whole route shows
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-19 · browser

- Given a person on a phone, 390 × 844, before any test
- When they open their tests
- Then each card's picture is a band 140 high above its title, wider than the title, and nothing is wider than the
  screen
- And tapping the archetypes' Start opens the test
- Test: apps/web/e2e/brand-test-cards.spec.ts

## S690-20 · persistence

- Given a person who finished the archetypes
- When they reload their tests, and open them in a second tab
- Then each time the trait inventory is Your next test, its Start the only primary
- Test: apps/web/e2e/brand-test-cards.spec.ts
