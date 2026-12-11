---
task: 542
title: 'The interview and the three analyses: the brand AI''s questions one at a time, then the archetype, personality and professional analyses'
---

# The interview and the three analyses

Once a person has finished the four tests, Xomoni's brand AI asks them five to eight follow-up questions at `/brand/interview`, one at a time, each answer saved as given; finishing the interview opens `/brand/analyses`, where the archetype, personality and professional analyses are made one after another, each its own request to the brand AI, and every analysis is kept with its date (#542, [ADR-0051](../adr/0051-a-trained-domain-only-brand-ai.md), [ADR-0052](../adr/0052-non-clinical-psychometrics.md)). A failure in one analysis never loses another, and *Try again* makes just that one. After a test is retaken, the interview can be taken again and *Update my analyses* makes new ones; the old are kept. Only the goal, role and career stage, the latest scores, the questionnaire's answers and the interview go to the brand AI, never a name or an email. Every page says it is brand insight, not a diagnosis. Everything is behind the `BRAND_BOOK` switch: off, every page answers 404.

The tests run against the local stack with the synthetic seed's made-up tests and prompts, and the fake AI that `playwright.config.ts` runs the site with (`BRAND_AI_FAKE=1`): it asks six fixed questions and writes made-up analyses, and plays the brand AI's failures when the person's data holds a marker such as `[[fake-ai:429]]` (`modules/brand-ai/README.md`). A person reaches their interview through the database's own functions, as themselves; the interview and the analyses are then used as a person uses them.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-542
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S542-01 · happy

- Given a person who finished the four tests
- When they follow Go on to your interview from their tests and answer each of the six questions, one at a time, the
  first with leading spaces and a line break, pressing Save and continue, then Save and finish on the last
- Then each question shows where it is, Question 1 of 6 to Question 6 of 6, under the note Brand insight, not a
  diagnosis
- And they land on their analyses, the six questions and six answers are stored in order, each answer exactly as
  typed, and they are at least interviewed
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-02 · happy

- Given a person who finished their interview
- When they open their analyses
- Then the archetype, personality and professional analyses are made one after another, each ready with today's
  date, and the page says 3 of 3 ready
- And each analysis names the four takes and the interview it was built from, and the person is analysed
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-03 · happy

- Given a person whose three analyses are ready
- When they press Read your archetype analysis
- Then the analysis shows its name, its title, its paragraphs and its list as written, with the note Brand insight,
  not a diagnosis, and nothing to edit
- And All your analyses leads back
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-04 · happy

- Given a person whose three analyses are ready, who then retakes the values test
- When they open their analyses, press Update my analyses and confirm
- Then each analysis was Out of date, and three new ones are made from the new take
- And the earlier ones are kept under Earlier versions, kept, and the earlier archetype analysis still opens
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-05 · happy

- Given a person who finished their interview, then retook the archetype test
- When they open their interview, press Retake the interview, read that the old one is kept, and confirm
- Then new questions start at Question 1 of 6
- And the first interview's questions and answers are all still stored
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-06 · invalid

- Given a person on the first question of their interview
- When they press Save and continue with only spaces written
- Then the page says Write an answer before you go on, and stays on the first question
- And no answer is stored
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-07 · invalid

- Given a person on the first question of their interview
- When they write 2,001 characters and press Save and continue, then 2,000
- Then the first is refused with Keep your answer to 2,000 characters, and nothing is stored
- And the second is stored whole, and the second question opens
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-08 · invalid

- Given a person who finished the four tests but not the interview
- When they open their analyses, then an analysis's address that isn't an analysis, then one of no analysis
- Then the analyses send them to the interview
- And each address shows the not-found page
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-09 · invalid

- Given a person with their interview open on the first question in two tabs
- When they answer it in the second tab, then answer the same question in the first
- Then the first tab says their interview changed in another tab, with Reload
- And Reload opens the second question, with only the second tab's answer stored
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-10 · error

- Given a person whose goal makes the fake brand AI answer as if rate-limited (429)
- When they open their interview for the first time
- Then the page says Xomoni's brand AI is busy just now, to try again in a minute, with no code or words of the AI's,
  and no question is stored
- And once the AI answers again, Try again shows the first of six questions
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-11 · error

- Given a person whose interview makes the fake brand AI time out
- When they open their analyses
- Then each of the three says the brand AI is busy, to try again in a minute, with Try again
- And no analysis is kept
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-12 · error

- Given a person whose interview makes the fake brand AI answer with something that isn't JSON
- When they open their analyses
- Then each of the three says the answer didn't come out right this time and to try again, showing none of the AI's
  words
- And no analysis is kept
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-13 · error

- Given a person who finished their interview, with one brand AI call left today
- When they open their analyses
- Then the archetype analysis is made, and the personality and professional analyses say to come back tomorrow
- And once calls are free again, Try again on the personality analysis makes just that one, and the archetype
  analysis is still there
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-14 · security

- Given a person who finished the four tests, signed out
- When they open their analyses, then their interview
- Then each sends them to sign in
- And once signed in, they are back on their interview, at its first question
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-15 · security

- Given one person's analyses, ready
- When another signed-in person opens the address of one of them
- Then they get the not-found page, with nothing of the analysis
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-16 · security

- Given the brand book switched off, here for one browser with the tests' cookie
- When a person opens their interview, their analyses, or one analysis
- Then each answers the site's own 404 with a 404 status
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-17 · security

- Given a person answering their interview
- When they answer the first question with an image tag that runs a script, and a script tag
- Then the answer is stored exactly as typed
- And their finished interview shows it as text: no image is drawn and no script runs
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-18 · empty

- Given a person who agreed on the start page and hasn't finished the four tests
- When they look at their tests, then open the interview's address
- Then there is no Go on to your interview
- And the interview's address sends them back to their tests: the five, while they are on (#635)
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-19 · empty

- Given a person who finished the four tests and never opened the interview
- When they open it, then reload it
- Then the first of six questions shows with its progress, and the six questions are stored with no answer
- And the reload shows the same first question, with no question written again
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-20 · cancel

- Given a person who finished their interview and then retook a test
- When they press Retake the interview and then Cancel
- Then the dialog closes and their finished interview still shows its answers
- And after a reload nothing changed: no new question is stored
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-21 · cancel

- Given a person whose analyses are out of date after a retake
- When they press Update my analyses and then Cancel
- Then the dialog closes, nothing is made, and the analyses are still Out of date
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-22 · a11y

- Given a person on the first question of their interview
- When they use the keyboard only: type in the answer box, Tab to Save and continue, then Enter
- Then the answer is stored, and the focus moves to the second question
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-23 · a11y

- Given the analyses, one analysis, a finished interview, and a retaken interview's first question with its message
  showing
- When axe checks each, in light and in dark mode
- Then it finds no serious or critical accessibility violation
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-24 · browser

- Given a 390 px phone with a touch screen
- When a person answers a question of their interview by tapping, opens their analyses and taps into one
- Then each page fits the screen with no sideways scrolling
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-25 · persistence

- Given a person who answered two of their interview's questions
- When they close the tab and open their interview again
- Then it opens at Question 3 of 6
- And both answers are stored, with the same six questions and none written again
- Test: apps/web/e2e/brand-interview-analyses.spec.ts

## S542-26 · persistence

- Given a person whose archetype analysis was made before the tab closed, the other two not yet
- When they open their analyses again
- Then only the two missing analyses are made, and all three are ready
- Test: apps/web/e2e/brand-interview-analyses.spec.ts
