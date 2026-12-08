---
task: 617
title: 'Tests v2: the pages for every new kind of item, with pause and resume across visits'
crud: create, read, update, delete
---

# The five tests' pages

A signed-in person who agreed to the brand book's consent takes Xomoni's five tests at `/brand/tests/v2` (#617, [ADR-0060](../adr/0060-five-tests-basic-as-a-part-of-advanced.md)): each test starts at its free basic level, one page per part (Likert statements, most and least like me as a table, cards sorted then ranked, two-pole sliders, written prompts, gated sections) and a big part over pages of about the same size, every answer saved as it is given under the contract's keys, in the order given even after a refused write, and picked up on the page where it stopped, on any device. The test's intro opens its first page only, and a part without a title is named by its kind, never by the test's title. At *Finish*, an optional prompt left empty counts as skipped, and anything else left is named, each a link to it. A finished level shows its done state with the next test, and at basic what the advanced level adds and *Continue to advanced*, which goes on in the same take: payment comes last (the founder's decision of 2026-12-07), so the advanced level is open to every signed-in person until the payment task (#620) replaces the access port. Each test page ends with its *Scientific and research sources*. The database checks every answer against its kind, the person's level and the session's owner.

The tests run against the local stack with the synthetic seed's made-up tests in contract v2 (`apps/web/test/fixtures/brand-seed-v2/instruments`), never the private ones. `playwright.config.ts` turns the brand book on and sets `BRAND_TESTS_V2=on`; a test turns the brand book off for its own browser with the tests' cookie. The access port's refusal (what the payment task will use) is proven by pgTAP (`supabase/tests/database/brand_tests_v2_answers.test.sql`, which switches the port inside its transaction) and the unit tests.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-617
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S617-01 · happy · create

- Given a person who agreed to the brand book's consent
- When they open the fixture personality test, start its basic level and choose Agree for the first two statements
- Then their take is at the basic level, the database holds the two answers as points of the scale
- And after a reload both are still chosen
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-02 · happy

- Given a person on the fixture values and why test's basic level
- When they answer its four statements, sort its three cards into piles (the pile with a share reads full once it
  holds its share), add two cards to the ranking and move one up, and write the prompt
- Then the database holds each answer under its key: the points, each card's pile, the ranking in order, and the
  written answer marked private
- And the test's intro shows on its first page only
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-03 · happy

- Given a person who answered every statement of the personality test's basic level
- When they press Finish the basic level
- Then the page says Basic level done, says the advanced level asks 4 more questions, and offers Continue to advanced,
  with no price, no lock and no call to buy anything
- And it offers the next test, the values and why test, by its link
- And the test's Scientific and research sources list its references and credit, each link opening in a new tab with
  rel nofollow noopener noreferrer
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-04 · happy · update

- Given a person who chose Agree for a statement
- When they choose Disagree for it
- Then the database holds Disagree only, and after a reload Disagree is chosen
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-05 · cancel · delete

- Given a person who wrote an answer to a written prompt
- When they empty it, skip the prompt, then press Answer it instead
- Then the answer is gone from the database, and nothing of the prompt is stored
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-06 · invalid · create

- Given a person's personality take in progress
- When an answer of 9, off the scale of 1 to 5, is sent to /api/brand/v2/answers
- Then the route answers 422, naming the answer and why: Choose one point of the scale
- And nothing is stored
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-07 · invalid

- Given a person's values take at the basic level
- When an advanced question, a ranking of a card from a pile that isn't ranked, or a write carrying scores is sent
- Then the route answers 422 for the first two, naming each (part of the advanced level; rank only cards from the
  piles shown), and 400 for the scores
- And nothing is stored
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-08 · invalid

- Given a person who answered three of the personality test's four basic statements
- When they press Finish the basic level
- Then the page says Answer every question to finish: 1 is left, and names the fourth statement as a link
- And the link takes the focus to that statement, and the take stays in progress
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-09 · error

- Given a person taking a test, whose browser goes offline
- When they choose Agree for a statement
- Then the page says it couldn't save that, with Try again, and Agree stays chosen
- And once back online, Try again saves it
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-10 · error · update

- Given a person whose answer Agree is saved, while the server can't save answers (503)
- When they change it to Neutral
- Then the page says their answers are kept, with Try again, and the database still holds Agree
- And once the server is back, Try again saves Neutral
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-11 · error

- Given a person taking a test, whose write the server refuses as one too many (429, try again in a second)
- When they choose Neutral for a statement
- Then the page says they're answering faster than it can save
- And a second later the answer is saved by itself
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-12 · security

- Given a visitor who isn't signed in, whose account has agreed to the brand book's consent
- When they open a test's page, or post answers to /api/brand/v2/answers
- Then the page sends them to sign in and the route answers 401
- And once signed in, they are back on the test's page
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-13 · security · read

- Given one person's personality take in progress, with one answer
- When another signed-in person opens the same test, and posts an answer to that take
- Then they see their own test not started, with nothing of the first person's chosen, and the route answers 404
- And the owner's answer is unchanged
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-14 · security

- Given the brand book switched off, here for one browser with the tests' cookie
- When a person opens the five tests' overview, a test or the sample, or posts answers
- Then each page answers the site's own 404 with a 404 status, and so does the route
- And nothing is stored
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-15 · security

- Given a person's take in progress
- When answers are posted from another site
- Then the route refuses them with 403, and nothing is stored
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-16 · empty

- Given a person who has just agreed on the start page
- When they follow See your five tests from their tests
- Then the five tests are listed, each Not started with Start, and on a computer My brand's phone tabs stay hidden
- And from the foot of a test's intro, Back to your tests opens the overview at its top
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-17 · empty

- Given a signed-in person who never agreed to the consent
- When they open the five tests' overview, or a test
- Then they are sent to /brand/start
- And the start page announces five tests, with the basic and the advanced levels' times, not the four
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-18 · cancel

- Given a person who answered the values test's four statements
- When they press Save and finish later
- Then the overview shows the test Basic in progress, 5 of 9 answered (the ranking counts as done while no card is in
  a ranked pile)
- And Continue opens it on its second part, the cards
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-19 · security

- Given a person on the five tests' sample page, made for review
- When they answer a question
- Then the page says All answers saved, and no request reaches the answers' routes: the sample keeps everything in
  the page
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-20 · a11y

- Given a person on the personality test
- When they use the keyboard only: arrow keys along each statement's scale and Tab to the next, then Enter
- Then each statement is answered Neutral and saved, the focus reaches Finish the basic level, and Enter finishes it
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-21 · a11y

- Given the overview, a test in progress and a test's done state
- When axe checks each, in light and in dark mode
- Then it finds no serious or critical accessibility violation
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-22 · browser

- Given a 390 px phone with a touch screen
- When a person opens the overview, starts the values test and taps a statement and a card's pile
- Then each page fits the screen with no sideways scrolling, and both answers are stored
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-23 · persistence · read

- Given a person who answered three of the personality test's statements
- When they sign in on another device and open the test
- Then the three answers are chosen there, and the fourth is not
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-24 · security · delete

- Given one person's take with two answers
- When another signed-in person posts a write clearing one of them
- Then the route answers 404, and both answers stay in the database
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-25 · happy · update

- Given a person who finished the personality test's basic level
- When they press Continue to advanced, answer the four advanced statements and finish the advanced level
- Then the same take is at the advanced level, the basic answers still chosen, and the page says Advanced level done
- And the database holds all eight answers in that one take
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-26 · happy

- Given a person at the archetype and shadow test's advanced level, on its optional gated section
- When they tick each box (one age box only, the page's own), open it, give their mood as Good, write a reflection,
  and give their mood after as Low
- Then a calm support card offers a helpline, its link to findahelpline.com
- And the database holds the opt-in with every confirmation, both moods and the reflection marked private
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-27 · error · create

- Given a person opening the archetype and shadow test's gated section, whose opt-in write the server holds a moment
  and then refuses as one too many (429, try again in a second)
- When they give their mood and answer a statement inside the section meanwhile
- Then the page says they're answering faster than it can save, and then All answers saved, never Open this section
  first
- And the database holds the opt-in, the mood and the statement, and no write sent anything of the section ahead of
  its opt-in
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-28 · persistence · read

- Given the fixture strengths test, whose first part has 30 basic statements
- When a person starts it
- Then the page says Part 1 of 2 · Page 1 of 2 and shows statements 1 to 15
- And Next shows statements 16 to 30 on page 2, its heading taking the focus
- And after answering statement 16 and a reload, the test opens on page 2 with it chosen, 16 of 33 answered
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-29 · happy · create

- Given a person who answered every basic question of the values test but left its optional prompt empty
- When they press Finish the basic level
- Then the level is done, and the database holds the prompt as skipped
- Test: apps/web/e2e/brand-tests-v2.spec.ts

## S617-30 · a11y

- Given a person on the sample's most and least like me
- When they look at a group, and choose by keyboard
- Then it is a table named Group 1, each statement once as a row, with a Most like me and a Least like me column
- And the arrow keys move the choice within a column, the statement chosen there can't be chosen in the other, and
  axe finds no serious or critical violation
- Test: apps/web/e2e/brand-tests-v2.spec.ts
