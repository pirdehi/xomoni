---
task: 544
title: 'My Brand Book in the dashboard, and the sign-up journey: new accounts start with the brand book'
---

# My Brand Book and the sign-up journey

With the brand book on, a new account starts with it (#544): an email sign-up's confirmation and a Google sign-in go
through `/auth/landing`, which records the account as signed up, once, and sends it to `/brand/start`, unless it asked
for another page, such as `/connect` or `/welcome` from the extension. A new account is one with no brand profile whose
email was confirmed within the last 30 minutes; everyone else lands where they did before, and a password sign-in never
goes through the landing. The dashboard shows *My Brand Book* first in its sidebar, its phone bar and *More*, and its
Overview has a card, *Get your brand book* or the person's next step, until the brand book is ready. `/brand` is My Brand
Book's overview, inside the dashboard's menus: the journey from the stored stage, one button for the next step, the note
that this is brand insight and not a diagnosis, and the extension as an optional, later step. Its tabs are Overview,
Brand book, Tests and Analyses; a tab or a step whose page isn't in the build yet is never a link. While the
`BRAND_BOOK` switch is off, nothing of it shows and every sign-up lands on the dashboard, as before.

The tests run against the local stack. Stages past the tests are written as the database's functions leave them (a
profile at that stage, agreed to the current consent), since what My Brand Book shows depends on the stage alone.
`playwright.config.ts` turns the brand book on; a test turns it off for its own browser with the tests' cookie, which
only the local test build honours. A Google sign-in can't run in a browser test; the landing it goes through is the
same, and the callback's choice is covered by `modules/auth`'s unit tests.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-544
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S544-01 · happy

- Given the brand book is on
- When a person signs up with their email and confirms it from the email
- Then they land on Start your brand book, signed in
- And their account is recorded as signed up exactly once, at the stage signed_up
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-02 · happy

- Given an account that already exists
- When it signs in with its password
- Then it lands on the dashboard's Overview, as before, with My Brand Book first in the sidebar
- And a Get your brand book card leads to My Brand Book, which shows Start here
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-03 · happy

- Given a person who agreed and began their tests
- When they open My Brand Book from the dashboard's sidebar
- Then the start is Done and the tests are the current step, with Continue your tests
- And Continue your tests opens their tests inside the dashboard's menus, My Brand Book current and the Tests tab
  current
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-04 · happy

- Given a person signing up from /signup?next=/connect, as the extension sends them
- When they confirm their email
- Then they land on /connect, the page they asked for
- And their account is still recorded as signed up, once
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-05 · happy

- Given a person who finished all four tests
- When they open My Brand Book
- Then the tests are Done and the interview is the current step
- And its button opens the interview once that page is built; until then it says the step opens soon, and neither it
  nor the step is a link
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-06 · invalid

- Given a sign-up's confirmation link whose next was changed to another site
- When the person opens it and confirms
- Then they land on Start your brand book on this site, never the other one
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-07 · invalid

- Given a signed-in account that already has a brand profile
- When it opens the landing with a next of javascript:, a relative address, nothing, or 3,000 characters
- Then each lands on the dashboard, as if no page was asked for
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-08 · invalid

- Given a signed-in person
- When they open an address under My Brand Book that names no page
- Then the site's not-found page answers with a 404
- And My Brand Book's four tabs link only to pages that answer, the others shown as Soon
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-09 · error

- Given a sign-up confirmed once
- When its link is opened again, in another browser
- Then the page says the link is invalid, already used or expired, and that browser isn't signed in
- And nothing more is recorded for the account
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-10 · error

- Given a person on their confirmation page
- When the network is down as they confirm
- Then the page says something went wrong and stays where it is
- And once back online, a reload and Confirm and continue land them on Start your brand book
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-11 · error

- Given a person signing in with Google
- When Google refuses, or the code it sends back is bad
- Then they are back on sign-in with the message, not signed in
- And My Brand Book sends them to sign in
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-12 · security

- Given a signed-in account that already has a brand profile
- When it opens the landing with a next of https://evil.example, //evil.example, /\evil.example or /.//evil.example
- Then each lands on this site's dashboard, never another site
- And a new account given //evil.example lands on its brand book's start, on this site
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-13 · security

- Given a visitor who isn't signed in
- When they open the landing, then My Brand Book
- Then the landing sends them to sign in, recording nothing, and My Brand Book does too
- And after signing in they are back on My Brand Book
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-14 · security

- Given the brand book switched off
- When a person signs up and confirms their email
- Then they land on the dashboard, as before, with no My Brand Book in the sidebar, the phone's bar or More, and no
  card
- And /brand answers 404, and nothing is recorded for them
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-15 · security

- Given two people, one who started their brand book and one who didn't
- When each opens My Brand Book
- Then the first sees Take your tests and the second Start here: each only their own journey
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-16 · empty

- Given a person who never started
- When they open My Brand Book
- Then it says calmly that they haven't started, with Start your brand book as the one button
- And every later step waits, Later or Soon, with no link, the note says Brand insight, not a psychological
  assessment, and the extension is offered as optional
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-17 · empty

- Given an account with nothing of the brand book on its dashboard yet
- When it starts, and later its brand book is ready
- Then the card first offers Get your brand book, then names the next step, Take your tests, with Open My Brand Book
- And once the brand book is ready the card is gone
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-18 · cancel

- Given a new account on Start your brand book
- When the person leaves for the dashboard from the header
- Then the dashboard opens, with the Get your brand book card
- And nothing is started: the stage is still signed_up
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-19 · cancel

- Given a new account that landed on Start your brand book
- When the person signs out without starting, and signs in again with their password
- Then they land on the dashboard with the card, not on the start again
- And the sign-up is still recorded only once
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-20 · a11y

- Given the dashboard with My Brand Book and its card, My Brand Book empty and on its way, and the tests in its menus
- When axe checks each, in light and in dark mode
- Then it finds no serious or critical accessibility violation
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-21 · a11y

- Given a person on the dashboard using the keyboard only
- When they press Tab through the page
- Then My Brand Book comes before Overview in the sidebar, and Enter opens it
- And Tab reaches Start your brand book, and Enter opens the start
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-22 · browser

- Given a 390 px phone with a touch screen
- When a person opens the dashboard
- Then Brand comes first in the bottom bar and My Brand Book first in More
- And tapping My Brand Book opens it, fitting the screen with no sideways scrolling, Brand marked current
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-23 · persistence

- Given a person in the middle of their tests
- When they reload My Brand Book, open it in a second tab, and sign out and in again
- Then each time it shows Continue your tests, and the dashboard's card names the same next step
- Test: apps/web/e2e/my-brand-book.spec.ts
