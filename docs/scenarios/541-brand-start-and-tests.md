---
task: 541
title: 'Start your brand book: goal, consent and the four tests, with resume, retake and history'
---

# Start your brand book and its four tests

A signed-in person gives their goal, role and career stage on `/brand/start`, says they are 18 or over and agrees to how their brand data is used, then takes the four tests at `/brand/tests`: the archetypes, the Big Five, the values and the professional questionnaire (#541, [ADR-0050](../adr/0050-brand-data-on-xomonis-server.md), [ADR-0052](../adr/0052-non-clinical-psychometrics.md)). Each answer is saved as it is given and a test opens again where it stopped; the database scores a finished test, and its result shows each score as a whole number, the archetypes' primary and secondary, and the change since the take before. A retake is a new take, and every earlier result is kept. Everything is behind the `BRAND_BOOK` switch: off, every brand page and the answers route answer 404.

The tests run against the local stack with the synthetic seed's made-up tests (`apps/web/test/fixtures/brand-seed/instruments`), never the private ones. Answering *Agree* to all six statements of the fixture archetypes gives the Fox 75 and the Owl and the Elk 50, as two statements are reverse-keyed. `playwright.config.ts` turns the brand book on; a test turns it off for its own browser with the tests' cookie, which only the local test build honours.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-541
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S541-01 · happy

- Given a person signed in, who hasn't started their brand book
- When they open /brand/start, give their goal and role, choose Mid-career, tick 18 or over and agree
- Then the consent says what is stored, that Xomoni's technical and support team can see their answers, results, analyses and
  brand book, that it is never sold or shared outside Xomoni unless a court order requires it, that the answers go to
  Xomoni's AI processor, and that they can delete or download all of it, with a
  link to the privacy policy's brand book section
- And they land on Your brand tests, with each of the four tests not started
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-02 · happy

- Given a person who started their brand book
- When they start the archetype test, answer Agree to every statement and press Finish and see results
- Then their result says their primary archetype is the Fox and their secondary the Owl, the Fox first at 75 out of
  100, Very like you, with the note Brand insight, not a psychological assessment
- And back on their tests, the archetype test is Done
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-03 · happy

- Given a person who started their brand book
- When they answer the professional questionnaire: a line of text, one option, one of several options and a number,
  leaving the optional story out
- Then each answer is stored as given, with the number as a number
- And its result lists their answers, and Not answered for the story
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-04 · happy

- Given a person who finished the archetype test with Agree throughout
- When they retake it from their tests, confirm, and answer Strongly agree throughout
- Then the retake is a new take with nothing answered, and its result shows the Fox at 100 out of 100, +25 since last
  time
- And their tests list the first take under Earlier results, whose result still shows 75 out of 100
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-05 · invalid

- Given a person on /brand/start
- When they press Agree and continue without filling anything in
- Then each field says what it needs: the goal, the role, the career stage, being 18 or over, and the consent
- And nothing is recorded: opening their tests sends them back to the start page
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-06 · invalid

- Given a person who answered four of the archetype test's six statements
- When they press Finish and see results
- Then the page says Answer every question to finish: 2 are left, and the test stays open
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-07 · invalid

- Given a person's archetype test in progress
- When an answer of 9, off the scale of 1 to 5, or an answer to a statement the test doesn't have, is sent to
  /api/brand/answers
- Then the route answers 422, naming the answer and why: Choose one point of the scale
- And nothing is stored
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-08 · invalid

- Given a person's archetype test in progress
- When a write of answers over 48 KB, a body that isn't JSON, a write without answers, or a write that carries scores
  is sent
- Then the route answers 413 for the large one and 400 for the others: a score is never taken from the browser
- And nothing is stored
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-09 · error

- Given a person taking a test, whose browser goes offline
- When they choose Agree for a statement
- Then the page says it couldn't save that, with Try again, and Agree stays chosen
- And once back online, Try again saves it: the page says All answers saved, and the answer is stored
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-10 · error

- Given a person taking a test, while the server can't save answers (503)
- When they choose Disagree for a statement
- Then the page says their answers are kept, with Try again, and Disagree stays chosen
- And once the server is back, Try again saves it
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-11 · error

- Given a person taking a test, whose write the server refuses as one too many (429, try again in a second)
- When they choose Neutral for a statement
- Then the page says they're answering faster than it can save and their answers are kept
- And a second later the answer is saved by itself
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-12 · security

- Given a visitor who isn't signed in
- When they open /brand/start, or post answers to /api/brand/answers
- Then the page sends them to sign in and the route answers 401
- And once signed in, they are back on /brand/start
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-13 · security

- Given one person's archetype test in progress, with one answer
- When another signed-in person opens its address or its results' address, or posts answers to it
- Then they get the not-found page with nothing of the test, and the route answers 404
- And the owner's answers are unchanged
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-14 · security

- Given the brand book switched off, here for one browser with the tests' cookie
- When a person opens /brand/start, /brand/tests, a test or a result, or posts answers
- Then each page answers the site's own 404 with a 404 status, and so does the route
- And nothing is stored
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-15 · security

- Given a person's archetype test in progress
- When answers are posted from another site, then 120 writes are sent within a minute, and one more
- Then the post from another site is refused with 403
- And the 121st write is refused with 429, a Retry-After and the words to wait, every write counting, and only the
  answer the limit let through is stored
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-16 · empty

- Given a person who has just agreed on the start page
- When their tests open
- Then the page says they haven't started a test yet, and each of the four tests is not started, with Start and no
  results or Retake
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-17 · empty

- Given a signed-in person who never agreed to the consent
- When they open /brand/tests, or a test's address
- Then they are sent to /brand/start
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-18 · cancel

- Given a person who finished the archetype test
- When they press Retake, read that their earlier result is kept, and press Cancel
- Then the dialog closes and nothing changes: after a reload the test is Done, its results link to the same take, and
  there is no take to continue
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-19 · cancel

- Given a person who answered two of the archetype test's statements
- When they press Save and finish later
- Then their tests show it in progress, 2 of 6 answered
- And Continue opens the same take with both answers chosen
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-20 · a11y

- Given a person on the values test
- When they use the keyboard only: arrow keys along each statement's scale and Tab to the next, then Enter
- Then each statement is answered Somewhat, the scale's middle, and saved, the focus reaches Finish and see results,
  and Enter opens the result
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-21 · a11y

- Given the start page with its messages showing, the tests, a test and a result
- When axe checks each, in light and in dark mode
- Then it finds no serious or critical accessibility violation
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-22 · browser

- Given a 390 px phone with a touch screen
- When a person starts their brand book, takes the trait test by tapping and reads its result
- Then each page fits the screen with no sideways scrolling
- Test: apps/web/e2e/brand-start-and-tests.spec.ts

## S541-23 · persistence

- Given a person who answered three of the archetype test's statements
- When they close the tab and open their tests again
- Then the test shows 3 of 6 answered, and Continue opens it with those three chosen and the fourth not
- And an answer typed in the questionnaire just before closing its tab is stored, sent as the tab closed
- Test: apps/web/e2e/brand-start-and-tests.spec.ts
