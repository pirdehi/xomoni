---
task: 621
title: 'Tests v2: the basic and advanced reports from the brand AI, and the brand book'
crud: read
---

# The five tests' results pages

A signed-in person who agreed to the brand book's consent reads their results of each of the five tests at `/brand/tests/v2/<test>/results` (#621, ADR-0062): their latest take with a finished level, scored on the server from the test's full definition, which only `brand_result_input_v2(key)` gives, and only for the person's own finished take. A take gone on to advanced reads as basic until advanced is finished. The report says what each sentence is based on, shows each score on its scale with its place among the person's own scores and, on a test with norms, its percentile "compared with N people internationally who took this test" (exactly N when the sample is a round thousand, "more than" otherwise), the comparison group picked in the address (`?group=`), the type lens and its echoes, the sides a person may prefer to open themselves closed, and, on a basic report, what the advanced level adds. The page ends with the test's *Scientific and research sources*, every link `rel="nofollow noopener noreferrer"` in a new tab, the norm dataset credited once there and never in the comparison. Before a level is finished, the page says so with the way to the test. A written answer kept private (the default) never reaches a report.

The page only reads: it scores the answers #617 saves on each visit and stores nothing, and the comparison group stays in the page's address, so its data's lifecycle is `read` (the answers' create, update and delete are [617-brand-tests-v2.md](617-brand-tests-v2.md)'s). The synthetic sample at `/brand/tests/v2/sample/results?test=<key>&level=basic|advanced` shows the five tests' reports from made-up answers, norms, lines and echoes, reading and saving nothing.

The tests run against the local stack with the synthetic seed's made-up tests in contract v2 (`apps/web/test/fixtures/brand-seed-v2/instruments`): the personality test's norms are of 1,000 made-up people with two groups, its report key has a lens, a line and echoes for every code, and its references and credit are example.com links. `playwright.config.ts` turns the brand book on and sets `BRAND_TESTS_V2=on`, which shows the sample too. A failure of Supabase as the server reads the results can't be reached from a browser test: the unit tests prove it (`apps/web/src/modules/brand/server/results-v2.test.ts`).

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-621
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S621-01 · happy · read

- Given a person who answered Agree to the four statements of the fixture personality test's basic level and
  finished it
- When they press See your results on its done state
- Then the basic report opens: its two domains, each on its 1–5 scale, percentiles compared with 1,000 people
  internationally who took this test (no "more than"), Fixture Sky at the 40th percentile and 2nd of their 2 domains
- And their type lens with its code, the echoes with the note that nobody named took the test, and What the advanced
  level adds, with no facets
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-02 · happy

- Given a person on their personality results
- When they reach the end of the page
- Then Scientific and research sources lists the test's two references and its credit, three entries, each link
  opening in a new tab with rel nofollow noopener noreferrer
- And the norm sample is named once on the page, in the sources, never in the comparison
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-03 · happy

- Given a person on their personality results, compared with everyone
- When they pick Synthetic group A under Compare with and press Compare
- Then the address carries ?group=f-18-34, the percentiles are that group's (Fixture Sky at the 45th), the comparison
  says among them only the group Synthetic group A, and the picker shows it
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-04 · happy · read

- Given a person who finished the personality test's basic level
- When they continue to advanced, answer its four statements, finish it and press See your results
- Then the advanced report opens with their facets under each domain, and nothing about what the advanced level adds
- And Your four shadow sides is closed until they open it
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-05 · happy

- Given a person who finished the personality test's basic level, went on to advanced and answered one advanced
  statement
- When they open their results
- Then the basic report shows, with What the advanced level adds and no facets, until advanced is finished
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-06 · happy

- Given a signed-in person on the sample's results, which open on the personality sample at basic
- When they pick Values and why, then see the advanced report
- Then the address and the report follow each choice, with no comparison group to pick
- And no request reaches the answers' routes
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-07 · invalid

- Given a signed-in person who agreed to the consent
- When they open the results of a test that isn't one of the five, or one of the five spelt with a capital
- Then the site's not-found page shows, and no report
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-08 · invalid

- Given a person who finished the personality test's basic level
- When their results' address names a group the test hasn't, markup, or a group too long to be one
- Then the report compares with everyone, Fixture Sky at the 40th percentile, and the picker shows Everyone
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-09 · invalid

- Given a signed-in person
- When they open the sample's results with a test and a level it hasn't
- Then the personality sample shows at basic, with the way to its advanced report
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-10 · error

- Given a person on their advanced personality results, whose browser goes offline
- When they open Your four shadow sides
- Then it opens and reads, with nothing to load, and the report stays on the page
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-11 · error

- Given a person who finished a test, while Supabase can't answer the server
- When they open its results
- Then the page says it couldn't load just now, to reload, and that nothing they saved is lost
- And the server logs why
- Manual: the server reads Supabase itself, out of a browser test's reach; results-v2.test.ts proves the message and
  the log with a store that fails

## S621-12 · error

- Given a person who finished a test, whose take the database gives in a shape the site can't read
- When they open its results
- Then the page says it couldn't load just now, rather than half a report
- Manual: the local stack's tests are written through the contract, so none is out of shape; results-v2.test.ts proves
  it with a store that refuses the shape

## S621-13 · security

- Given a visitor who isn't signed in, with an account that agreed to the consent
- When they open the personality results
- Then they are sent to sign in, with nothing of the results shown
- And once signed in, they are back on the results, which say to finish the basic level first
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-14 · security · read

- Given one person who finished the personality test's basic level and reads its results
- When another signed-in person opens the same address, with or without a group
- Then they see only their own state: Your results show here once you finish the basic level, with no percentile, no
  lens and no domains
- And the first person's results are unchanged after a reload
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-15 · security

- Given a person who answered the values and why test's basic level, its written prompt kept private as it is by
  default, and finished it
- When they open its results
- Then the report shows, and neither the answer nor its prompt is anywhere on the page or in its HTML
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-16 · security

- Given the brand book switched off, here for one browser with the tests' cookie, for a person with a finished level
- When they open their results, or the sample's at either level
- Then each answers the site's own 404 with a 404 status, and no score
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-17 · empty

- Given a person who started the personality test and answered two statements
- When they open its results
- Then the page says Your results show here once you finish the basic level, with Go to the test and the test's
  sources
- And Go to the test opens the test with both answers still chosen
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-18 · empty

- Given a signed-in person who never agreed to the consent
- When they open the personality results
- Then they are sent to /brand/start
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-19 · cancel

- Given a person on their personality results compared with Synthetic group A
- When they pick Everyone and press Compare
- Then the group is gone from the comparison, and Fixture Sky is back at the 40th percentile
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-20 · cancel

- Given a person on their personality results
- When they press Back to the test
- Then the test's page shows its basic level done, and the take is still finished at basic
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-21 · a11y

- Given a person on their personality results
- When they use the keyboard only: type Synthetic group B in Compare with, Tab to Compare and press Enter
- Then the address carries ?group=m-18-34, and Fixture Sky is at that group's 35th percentile
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-22 · a11y

- Given a basic report, the same compared with a group, and a test's finish-first page
- When axe checks each, in light and in dark mode
- Then it finds no serious or critical accessibility violation
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-23 · a11y

- Given the sample's results on a computer
- When axe checks each of the five tests' reports at basic and at advanced
- Then it finds no serious or critical accessibility violation, and each report ends with its sources
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-24 · browser

- Given a 390 px phone with a touch screen
- When a person opens each of the sample's five tests' reports at basic and at advanced
- Then each fits the screen with no sideways scrolling, and axe finds no serious or critical violation
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts

## S621-25 · persistence · read

- Given a person who finished the personality test's basic level
- When they sign in on another device and open their results, with Synthetic group A and then with everyone
- Then the same report shows there, scored the same, and again on the first device
- Test: apps/web/e2e/brand-tests-v2-results.spec.ts
