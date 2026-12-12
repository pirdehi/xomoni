---
task: 635
title: 'Tests v2: the roadmap, the interview and My Analyses read the five tests'
crud: read
---

# The five tests in the journey

While the five tests are on (`BRAND_TESTS_V2=on`), the brand book's journey moves from the four first tests to the five
(#635). The roadmap's step 2 is *Five tests*: each test with its level (basic or advanced) and progress, *Start*,
*Continue* or *Open* to its page (#617) and, once a level is finished, *See results* to its report (#621). The interview
opens once each of the five has a finished level; before that, its address and My Analyses' lead to the five tests, and
My Analyses still waits for a finished interview after them (#542). My Analyses lists every result: each of the five
tests' reports, then the four earlier tests' results. A person who took the four tests before keeps their results, and
if they finished all four, their interview and brand book carry on: the roadmap lists the four as *Your earlier tests*,
with no Retake.

With the five tests shown only as a sample, the roadmap keeps the four tests and links to the five's sample results; with
the switch off, nothing changes. Those two states are proven by the unit tests (`domain/roadmap.test.ts`,
`domain/journey.test.ts`, `server/pages.roadmap.test.ts`, `server/pages.interview.test.ts`), since the browser tests'
build has the switch on.

The person's data is only read here (`crud: read`): their takes, levels, results and analyses, never anyone else's.

The tests run against the local stack with the synthetic seeds' made-up tests and the fake brand AI. People are made
through the database's own functions as themselves (`apps/web/e2e/support/brand-v2.ts`'s `finishV2Basic` answers a
test's basic level as its pages would); `playwright.config.ts` turns the brand book and the five tests on, and a test
turns the brand book off for its own browser with the tests' cookie.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-635
```

## S635-01 · happy · read

- Given a person who agreed to the brand book and to the five tests, with none begun
- When they open their roadmap
- Then step 2 is Five tests, the current step, with its free basic level, listing Personality, Values and why, Strengths
  and career, Archetype and shadow and Brand perception in that order, each Not started with Start to its page
- And Take your tests, step 2 of 7, opens the five tests
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-02 · happy · read

- Given a person who finished Personality's basic level and began Values and why
- When they open their roadmap
- Then Personality says Basic done on its date, with See results, and Values and why says Basic in progress with how
  many are answered, Continue and no results yet
- And Continue your tests leads to the five tests, and See results of Personality opens its basic report
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-03 · happy · read

- Given a person who finished the basic level of each of the five tests
- When they open their roadmap
- Then step 2 is Done, each test Basic done, and the next step is step 3, Start your interview
- And it opens the interview at its first question
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-04 · happy · read

- Given a person who finished the five tests and their interview
- When they open My Analyses
- Then their three analyses are made, each built from the five tests' takes and levels, and Your test results lists the
  five tests' reports in order, each Basic level with its date and a link to its report
- And following one opens that test's basic report
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-05 · happy · read

- Given a person who finished the four first tests before the five were switched on
- When they open their roadmap
- Then the five tests are listed, and their four tests under Your earlier tests, each done with See results and no
  Retake
- And step 2 is Done, so Start your interview opens the interview
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-06 · happy · read

- Given a person who finished the four first tests before and then their interview
- When they open My Analyses
- Then their four earlier tests' results are listed, each with its date, and no five tests' results yet
- And following one opens that test's results page
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-07 · invalid · read

- Given a person who finished four of the five tests
- When they look for the interview, then open its address
- Then there is no Start your interview, step 2 is still the next step
- And the interview's address leads back to the five tests, with no question asked
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-08 · invalid · read

- Given a person who has begun none of the five tests
- When they open My Analyses' address, then again once the five are finished
- Then it first leads to the five tests
- And then to the interview, which a finished interview must come before, as before (#542)
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-09 · invalid · read

- Given a person who began Personality and finished no level of it
- When they open their roadmap, then the test's results address
- Then Personality says Basic in progress with no See results
- And the results address asks them to finish the basic level first
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-10 · error · read

- Given a person on their roadmap whose session then ends
- When they follow Start of Values and why
- Then they are sent to sign in, and once signed in they are on that test's page
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-11 · error · read

- Given a person who finished the five tests, when the brand AI is busy
- When they open the interview
- Then a calm message says the brand AI is busy, with Try again
- And once it answers again, Try again opens the first question
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-12 · error · read

- Given a browser where the site's scripts fail to load
- When a person follows See results of Personality on their roadmap
- Then the report opens, from the link the server sent
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-13 · security · read

- Given one person who finished Personality and the four earlier tests, and another person
- When the other opens their own roadmap, Personality's results address and the first person's earlier result
- Then the other sees only their own tests, not started, with no earlier tests, and the finish-first page
- And the first person's earlier result shows the site's not-found page, never their result
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-14 · security · read

- Given a visitor who isn't signed in
- When they open the roadmap's, the interview's and My Analyses' addresses
- Then each sends them to sign in, showing none of the roadmap or the results
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-15 · security · read

- Given a person who finished the five tests, for whom the brand book is then off
- When they open the roadmap, the interview and My Analyses
- Then each answers the site's 404
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-16 · empty · read

- Given an account that never started its brand book
- When it signs in
- Then the roadmap starts at step 1, Your goal and consent, with step 2, Five tests, ahead and nothing done
- And there are no earlier tests
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-17 · empty · read

- Given a person who took only the five tests and finished their interview
- When they open their roadmap, then My Analyses
- Then neither shows earlier tests: My Analyses lists only the five tests' results
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-18 · cancel · read

- Given a person on their roadmap
- When they follow Start of Strengths and career and go back before starting
- Then the roadmap is as it was, the test Not started
- And no take of it exists
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-19 · cancel · read

- Given a person on My Analyses with their three analyses made
- When they open Personality's report from it and go back
- Then My Analyses is as it was: the same results, no Update my analyses, and no analysis made again
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-20 · a11y · read

- Given the roadmap of a person with a finished level and four earlier tests
- When axe checks it in light and dark mode, then they press Tab to See results of Personality and Enter
- Then axe finds no serious or critical violation, every link is named with its test, and the report opens
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-21 · a11y · read

- Given My Analyses of a person with the five tests' results and four earlier ones
- When axe checks it in light and dark mode
- Then Your test results is a headed section of two named lists of links, with no serious or critical violation
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-22 · browser · read

- Given a 360 px phone with a touch screen
- When a person with every result opens their roadmap, then My Analyses
- Then the five tests and the results fit the screen with no sideways scroll, each test's and each result's link at
  least 44 px tall, and no serious accessibility violation
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts

## S635-23 · persistence · read

- Given a person on their roadmap with Archetype and shadow not started
- When they finish its basic level elsewhere, reload, then sign out and in
- Then the roadmap shows it Basic done with See results each time
- Test: apps/web/e2e/brand-five-tests-journey.spec.ts
