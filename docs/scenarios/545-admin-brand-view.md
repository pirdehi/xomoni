---
task: 545
title: BB.8 · The super-admin's view of each person's brand journey
---

# The super-admin's view of each person's brand journey

The console at `/product` shows where each person is on the brand journey and what they did (#545, [ADR-0050](../adr/0050-brand-data-on-xomonis-server.md)). The users list has each account's stage in plain words and its last brand activity, and keeps one stage with *Stage*, in the address as `?stage=`, beside the search and the sort. A person's page has a *Brand journey*: the stage and profile, the timeline in plain words, each test with its scores and its answers only on demand, the interview, the analyses drawn from their blocks, the coach's messages with the guardrail's answer, and the brand book's versions with the current one to read, all read-only. The overview has the funnel by stage, with a table view. The database logs every look in the audit log, which names it in plain words.

The people's journeys are made as a person makes them: signed in with their password, calling the database's own functions (`e2e/support/brand-journey.ts`). Run the tests with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-545
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S545-01 · happy

- Given Grace, who took the four tests, was interviewed, got her analyses and edited her brand book
- When a super-admin searches the users list for her email and opens her
- Then her row says Brand book edited or exported with her last brand activity, and her page's Brand journey says the
  same stage, Stage 7 of 7, with her goal and her consent's version
- And her four tests are listed, the archetypes finished with a score for each dimension and her primary archetype
- And her brand book lists two versions, the edited one Current, and Read the current version shows its twenty
  sections, her edit among them
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-02 · happy

- Given Grace with her edited book and Fay, who only started
- When the super-admin chooses Brand book edited or exported under Stage, then Started (goal and consent)
- Then the address keeps `?stage=` with the search, and the list keeps only Grace, then only Fay
- And the count says 1 account at the stage Brand book edited or exported
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-03 · happy

- Given Grace's page, her professional questionnaire with no scores
- When the super-admin presses Show answers on it
- Then each question comes with Grace's answer, her own words among them
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-04 · happy

- Given the console's overview
- When a super-admin opens it
- Then Brand journey by stage lists the eight stages, Signed up reached by every account (100%)
- And Show as table gives each stage's Reached, Of all accounts and At it now: the accounts at a stage add up to all
  of them, and no stage is reached by more than the one before it
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-05 · happy

- Given Grace's page
- When the super-admin reads her interview, her analyses and her coach's messages
- Then the interview shows the brand AI's question and her answer, in order
- And the newest analysis is open, drawn from its blocks, and Archetype analysis opens the archetype one
- And her question about the capital of France is marked Outside the brand domain, her question about her voice In the
  brand domain
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-06 · invalid

- Given an address with a stage the console doesn't know, `?stage=done`
- When a super-admin opens it
- Then Stage reads All stages and the list shows every stage, nothing refused
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-07 · invalid

- Given an analysis stored in an odd shape: a kind of block the console doesn't know, a heading without words, and a
  paragraph that looks like HTML
- When the super-admin opens that person's page
- Then the paragraph shows as the words it is, no image is drawn and nothing breaks the page's security policy
- And the analysis says 2 parts couldn't be shown
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-08 · invalid

- Given an address that names no account: an id that isn't one, and an id nobody has
- When a super-admin opens it
- Then the site's not-found page shows, and no brand journey
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-09 · error

- Given Grace's page, and the network down
- When the super-admin presses Show answers
- Then the test says Couldn't load the answers. Check the connection and try again., and shows none
- And once the network is back, Try again shows them
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-10 · error

- Given Grace's page, and the server answering the request for answers with an error
- When the super-admin presses Show answers
- Then the test says Couldn't load the answers, nothing of them is shown, and Show answers can be pressed again
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-11 · error

- Given a person's page open in the console, with their four tests
- When they delete their brand data, and the super-admin then presses Show answers
- Then the test says These answers are gone: the test no longer exists.
- And a reload shows them at Signed up with no test taken
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-12 · security

- Given an ordinary account, signed in
- When it opens a person's page in the console, the users list kept to a stage, or the overview
- Then each answers with the site's own 404 page and a 404 status, without the console or any brand journey
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-13 · security

- Given an ordinary account, signed in
- When it calls the brand views itself through the database's API: one person's journey, a test's answers, the
  funnel, and both lists kept to a stage
- Then each is refused as not allowed, it can't read the person's test either, and none of it is in the audit log
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-14 · security

- Given a super-admin who looked at the users list kept to a stage, at Grace's page, at one test's answers and at the
  overview
- When they open the audit log
- Then it says, with their email: Viewed the accounts' brand stages with the search and the stage, Viewed the brand
  journey and Viewed a test's answers with Grace's email, and Viewed the brand funnel
- And the database's line for the answers names Grace and that one test
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-15 · security

- Given a super-admin on Grace's page
- When the page has opened
- Then her answers are nowhere in the page, and the database logged no look at them
- And only once Show answers is pressed do they show, and the look is logged
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-16 · security

- Given a visitor who isn't signed in
- When they open a person's page in the console
- Then they are sent to the console's sign-in, with no brand data shown
- And once a super-admin signs in there, the page opens on the person's brand journey
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-17 · empty

- Given a person who signed up and did nothing else
- When a super-admin opens their page
- Then the Brand journey says Signed up, Stage 0 of 7, that they haven't started the brand book yet, and for each part
  that there is nothing yet: no event, test, interview, analysis, coach message or brand book
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-18 · empty

- Given a search whose accounts are at no one stage asked for
- When the super-admin keeps the list to Interviewed
- Then the page says No account matches the search at the stage Interviewed, with no table
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-19 · cancel

- Given a super-admin who showed a test's answers
- When they press Hide answers, then Show answers again
- Then the answers go, and come back without asking the database again: one look in the audit log
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-20 · cancel

- Given the users list kept to Brand book edited or exported
- When the super-admin chooses All stages
- Then `?stage=` leaves the address, the search stays, and every stage is listed again
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-21 · a11y

- Given Grace's page with a test's answers shown and her book open, the users list kept to a stage, and the overview's
  funnel
- When axe checks each, in light and in dark mode
- Then it finds no serious or critical violation
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-22 · a11y

- Given Grace's page, by keyboard only
- When the super-admin tabs to Show answers and presses Enter, then tabs to Read the current version and presses Enter
- Then the answers show and take the focus, and then the book opens
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-23 · browser

- Given a phone's screen, 390 pixels wide
- When the super-admin opens Grace's page and her book, whose story is one long word, and then the users list
- Then the page never scrolls sideways: the long word wraps, and the list scrolls inside its own box
- Test: apps/web/e2e/admin-brand.spec.ts

## S545-24 · persistence

- Given the users list kept to Brand book edited or exported
- When the super-admin reloads it, then opens Grace and goes back
- Then Stage still reads Brand book edited or exported, the address keeps it, and the list is still kept to it
- Test: apps/web/e2e/admin-brand.spec.ts
