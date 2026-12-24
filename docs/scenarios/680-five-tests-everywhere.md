---
task: 680
title: 'Tests v2: the brand AI, the glance, the links and the home page follow the five tests'
crud: read
---

# The five tests everywhere

While the five tests are on (`BRAND_TESTS_V2=on`), every place that still pointed to the four first tests follows the
five (#680), with #635's one rule for which tests are a person's and when they are done:

- **Results.** The brand AI's knowledge-base lookup and the brand at a glance read the five tests' results: the
  archetypes, the Big Five domains and the values the five tests name, and the primary archetype of Archetype and
  shadow. A person who took the four first tests before keeps them: where the five tests have no reading yet, the four's
  results are used, as before.
- **Links.** The coach's *Go to your tests*, the interview's *Finish later*, the start page's *Go to your tests* and,
  on the brand book's outline before the tests (#760), the current step's way on lead to the five tests' page,
  `/tests/v2`.
- **Words.** The home page, the brand book's service page and the dashboard's card say five tests and about 35 minutes;
  the home page is static, so it follows the server's switch, never a request.

With the five tests shown only as a sample, or off, every place is as it was: the four tests' results, links and words.
Those two states are proven by the unit tests (`domain/coach.test.ts`, `domain/book-generation.test.ts`,
`domain/journey.test.ts`, `application/glance.test.ts`, `application/roadmap.test.ts`, `server/pages.interview.test.ts`,
`server/pages.coach.test.ts`, `brand-ai/domain/retrieval.test.ts`, landing's `ui/home-page.test.tsx` and
`server/home.test.ts`), since the browser tests' build has the switch on.

The person's data is only read here (`crud: read`): their tests' results, for their own glance and their own brand AI,
never anyone else's.

The tests run against the local stack with the synthetic seeds' made-up tests and the fake brand AI. People are made
through the database's own functions as themselves (`apps/web/e2e/support/brand-v2.ts`'s `finishV2Basic` answers a
test's basic level as its pages would, with given answers where a test needs a particular archetype);
`playwright.config.ts` turns the brand book and the five tests on, and a test turns the brand book off for its own
browser with the tests' cookie.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-680
```

## S680-01 · happy

- Given a person who agreed to the brand book and took no test
- When they open the brand coach, Xomoni's window since #748
- Then its note says its answers get better with their five tests, and *Go to your tests* opens the five tests'
  page
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-02 · happy

- Given a person with each of the five tests' basic level finished, at the interview's first question
- When they press *Finish later*
- Then the five tests' page opens
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-03 · happy

- Given a person who agreed to the brand book and took no test
- When they open the brand book's address and follow its outline's way on
- Then the address stays on the outline (#760), and its way on leads to the five tests' page, the step before the book
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-04 · happy · read

- Given a person whose brand book is ready, who took Archetype and shadow with answers that lead to The Fixture Hare
- When they open their roadmap
- Then the brand at a glance shows The Fixture Hare as their primary archetype, from the five tests, not the four
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-05 · happy

- Given a visitor
- When they open the home page, then the brand book's service page
- Then the hero's line, *How long does it take?*, the last section and the page's description say five tests and about
  35 minutes, the service page's answer too, and neither says four short tests
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-06 · happy

- Given a person who already agreed to the brand book
- When they open the start page and press *Go to your tests*
- Then the five tests' page opens
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-07 · invalid

- Given a person with four of the five tests finished
- When they open the brand book's address, then the coach
- Then the outline's current step says *4 of 5 tests finished* and its way on leads to the five tests, and the coach's
  *Go to your tests* still does: the tests aren't done
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-08 · invalid

- Given a person with the five tests finished and no interview
- When they open the brand book's address, then the coach
- Then the outline's way on leads to the interview, and the coach offers *Go to your interview*, not the tests
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-09 · invalid

- Given a person who finished the four first tests before the five, and no interview
- When they open the brand book's address, then the coach
- Then their four tests count as done: the outline's way on leads to the interview, and the coach offers *Go to your
  interview*
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-10 · error

- Given a person on the coach whose session then ends
- When they follow *Go to your tests*
- Then they are asked to sign in, and after signing in the five tests' page opens
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-11 · error

- Given a person who agreed, whose browser fails to load the site's scripts
- When they open the coach's address, /coach
- Then the server still sends them to Your journey (Xomoni's window needs the scripts, #748), whose next step, plain
  HTML from the server, opens the five tests' page
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-12 · error

- Given a visitor whose browser fails to load the site's scripts
- When they open the home page
- Then the hero's line, the questions and the last section still say five tests, from the server
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-13 · security

- Given a visitor who isn't signed in
- When they open the coach, the interview, the brand book or the five tests' addresses
- Then each sends them to sign in, and no way to the tests is shown
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-14 · security

- Given a person for whom the brand book is switched off
- When they open the coach, the interview or the brand book
- Then each answers 404
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-15 · security · read

- Given one person whose five tests lead to The Fixture Hare, and another whose book is ready from the four tests only
- When each opens their roadmap
- Then the first sees The Fixture Hare, and the second their own archetype from the four tests, never the Hare
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-16 · empty

- Given an account that never started the brand book
- When it opens the dashboard
- Then the card *Get your brand book* says five tests, each with a free basic level, not four short tests
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-17 · empty · read

- Given a person whose brand book is ready from the four first tests, with none of the five taken
- When they open their roadmap
- Then the brand at a glance keeps their primary archetype from the four tests
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-18 · cancel

- Given a person at the interview's first question with an answer typed and not saved
- When they press *Finish later*, then Back
- Then the five tests' page opened, and Back shows the same first question, with no answer of theirs saved
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-19 · cancel

- Given a person in Xomoni's window who asked nothing
- When they follow *Go to your tests*, then Back
- Then they are on Your journey with the window closed; opened again, it is a new chat that still leads to the five
  tests, with no message on the page or kept
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-20 · a11y

- Given a person on the coach before their tests
- When axe checks the page and, from the window's question box, they Shift+Tab to *Go to your tests* and press Enter
- Then there is no serious or critical violation, and the five tests' page opens
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-21 · a11y

- Given a visitor on the home page
- When they Tab to *How long does it take?* and press Enter
- Then it opens with the five tests' answer, and axe finds no serious or critical violation
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-22 · browser

- Given a 360 px phone with a touch screen
- When a visitor opens the home page, then signs in and opens the coach
- Then the hero says five tests and the coach's *Go to your tests* leads to them, each page fitting the screen
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-23 · browser

- Given a 360 px phone with a touch screen
- When a person at the interview taps *Finish later*, and another before their tests taps the way on of the brand book's
  outline
- Then each reaches the five tests' page, with nothing wider than the screen
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts

## S680-24 · persistence · read

- Given a person on the coach before their tests
- When they reload and open Xomoni again from its round button, then open the coach and the brand book's address in
  a second tab
- Then *Go to your tests* leads to the five tests each time, and so does the way on of the book's outline
- Test: apps/web/e2e/brand-five-tests-everywhere.spec.ts
