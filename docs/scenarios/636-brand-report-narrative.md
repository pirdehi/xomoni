---
task: 636
title: 'Tests v2: the brand AI writes the reports’ narrative, grounded on the scores'
crud: create, read, update, delete
---

# The five tests' reports in the brand AI's words

When a person opens the report of one of the five tests at the level they finished, compared with everyone, the brand AI writes its words (#636, [ADR-0071](../adr/0071-the-reports-words-written-by-the-brand-ai-from-their-facts.md)): a short summary first on the page, *Your report in words*, and a sentence or a few at the top of each open section, above the scores and readings they rest on, which all stay. Every sentence cites the report's own facts by id, and the website keeps it only when each id is one of the facts, it names something of them, every number in it is theirs, and it says nothing clinical, about hiring, violent or generic. What each sentence is based on is the facts' own words. The closed sections (the shadow sides, in the grip, the unlived life, the reflection) and others' view are never given to the AI, and a comparison group shows the report without the words, which are written for everyone.

The words are written once per take and level, when the page opens without them, and kept in `brand_report_narratives` with the digest of the facts they were written from: a reload or another device reads them with no new call, and words from facts that changed since, or that no longer pass the checks, are written again (create, read, update). *Delete my brand data* and withdrawing the five tests' consent delete them (delete). Whenever the brand AI is unreachable, over the day's allowance, or answers something that fails the checks, the report shows from the scores alone, as it always did, with a way to try again.

The tests run against the local stack with the synthetic seed's made-up tests (`apps/web/test/fixtures/brand-seed-v2`) and prompts (`apps/web/test/fixtures/brand-seed/prompts`, `report.basic` and `report.advanced` among them). The site runs with the fake AI, which writes one made-up sentence per section, each naming its fact, and plays a failure for a marker in the person's own shared words (the brand perception test's audience). A level is finished through the database's own functions, as the test pages would, only quicker. The brand AI's real prompts are private and never run in CI.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-636
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S636-01 · happy · create

- Given a person who finished the basic level of the fixture personality test
- When they open its results
- Then *Your report in words* shows the brand AI's summary, its note and what each sentence is based on
- And one narrative is kept for the take at basic, with a 64-digit digest of its facts, after one call to the brand AI
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-02 · happy

- Given a person whose personality report has its words
- When they read Your 2 domains and Echoes
- Then each starts with its own sentence and what it is based on
- And the scores, their places and the echoes stay below it, and the words come first on the page
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-03 · happy · create

- Given a person who finished the basic level of the personality and the values tests
- When they open each report, then the sample's personality report
- Then each of their two reports gets words of its own, kept apart
- And the sample's report has none, and asks the brand AI for nothing
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-04 · persistence · read

- Given a person whose report has its words
- When they reload the page
- Then the same words show at once, with no "putting your report into words" status
- And the brand AI isn't asked again
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-05 · persistence · read

- Given a person whose report has its words
- When they sign in on another device and open the same report
- Then they read exactly the same words
- And the brand AI isn't asked again
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-06 · happy · update

- Given a person whose kept words were written from facts that have changed since
- When they open the report again
- Then the words are written again from the current facts and replace the old ones, one row for the take and level
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-07 · empty

- Given a person who agreed to the five tests and finished no level yet
- When they open the personality results
- Then the page says the results come once the basic level is finished, with no words and no status
- And the brand AI isn't asked, and nothing is kept
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-08 · empty

- Given a person opening their finished report for the first time, its words not written yet
- When the page opens and the brand AI is still writing
- Then the report from the scores shows at once, with the status that the brand AI is putting it into words
- And the words take their place when they come, and the status clears
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-09 · invalid

- Given a person with a finished personality report
- When they open it compared with the group f-18-34
- Then the group's report shows, with its percentiles, and no words, which are written for everyone
- And the brand AI isn't asked; compared with everyone again, the words are written
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-10 · invalid · read

- Given a person whose kept words were changed in the database to a clinical sentence
- When they open the report
- Then the changed words are never shown
- And the words are written again, and the kept ones pass the checks
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-11 · invalid · create

- Given a person whose perception report quotes their words, which make the fake brand AI answer what isn't JSON
- When they open the report
- Then it shows from the scores, with their own words, and says it couldn't be put into words this time
- And nothing is kept, after the brand AI's one retry
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-12 · error · create

- Given a person whose report the brand AI can't reach (the fake AI answers a server error)
- When they open the report
- Then every section shows from the scores, with no AI sentence anywhere, and a way to try the words again
- And nothing is kept
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-13 · error · create

- Given a person who used today's brand AI allowance
- When they open their report
- Then it shows from the scores, no call is made, and nothing is kept
- And once calls are free again, Try the words again writes and keeps them
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-14 · error · create

- Given a person opening their report while the network drops the page's request for its words
- When the request fails
- Then the report stays as it is from the scores, with Try the words again, and nothing is kept
- And once the network is back, Try the words again writes and keeps them
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-15 · security · read

- Given a person whose report has its words
- When another account opens the same address, and reads brand_report_narratives through the Data API
- Then it sees only its own state, the way to finish the test, with no words
- And the Data API gives it none of the first person's rows
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-16 · security · update

- Given a person whose report has its words
- When another account calls brand_save_report_narrative for that take, or updates the row through the Data API
- Then the function refuses it as no take of theirs, and the update is refused
- And the first person's words are unchanged
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-17 · security · delete

- Given a person whose report has its words
- When another account deletes the row through the Data API, and a signed-out visitor reads the table
- Then the delete is refused, and the visitor gets nothing
- And the words stay
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-18 · security · read

- Given a person whose report has its words, and a signed-out visitor
- When the visitor opens the report's address
- Then they are sent to sign in, and see none of the words
- And once signed in as that person, the words show
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-19 · cancel · delete

- Given a person whose report has its words, on their account page
- When they open Delete my brand data, type delete, and press Cancel
- Then the dialog closes, and the words are kept and still shown on the report
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-20 · cancel · delete

- Given a person whose report has its words, on their account page
- When they confirm Delete my brand data
- Then the words are deleted with the rest of their brand data
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-21 · cancel · delete

- Given a person whose report has its words, on their account page
- When they confirm withdrawing their consent to the five tests
- Then their takes are deleted, and the words with them
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-22 · a11y

- Given a person whose report has its words
- When the report is checked in the light and the dark scheme
- Then there is no serious accessibility violation
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-23 · a11y · create

- Given a person whose report couldn't be put into words, the status saying so
- When they reach Try the words again by keyboard and press Enter
- Then the words are written, the status clears, and there is no serious accessibility violation
- Test: apps/web/e2e/brand-report-narrative.spec.ts

## S636-24 · browser

- Given a person on a 390 px phone whose report has its words
- When the report opens
- Then the words and the report fit the screen, with nothing wider than it
- Test: apps/web/e2e/brand-report-narrative.spec.ts
