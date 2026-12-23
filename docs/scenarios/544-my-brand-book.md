---
task: 544
title: 'Brand Book in the dashboard, and the sign-up journey: new accounts start with the brand book'
---

# Brand Book and the sign-up journey

With the brand book on, a new account starts with it (#544): an email sign-up's confirmation and a Google sign-in go
through `/auth/landing`, which records the account as signed up, once, and sends it to `/start`, unless it asked
for another page, such as `/connect` or `/welcome` from the extension. A new account is one with no brand profile whose
email was confirmed within the last 30 minutes; everyone else lands where they did before, and a password sign-in never
goes through the landing. The dashboard shows *Brand Book* first in its sidebar, its phone bar and *More*, and its
Overview has a card, *Get your brand book* or the person's next step, until the brand book is ready. `/journey` is My Brand
Book's overview, inside the dashboard's menus: the journey from the stored stage, one button for the next step, the note
that this is brand insight and not a diagnosis, and the extension as an optional, later step. Its tabs are Overview,
Brand book, Tests and Analyses; a tab or a step whose page isn't in the build yet is never a link. While the
`BRAND_BOOK` switch is off, nothing of it shows and every sign-up lands on the dashboard, as before.

The tests run against the local stack. Stages past the tests are written as the database's functions leave them (a
profile at that stage, agreed to the current consent), since what Brand Book shows depends on the stage alone.
`playwright.config.ts` turns the brand book on; a test turns it off for its own browser with the tests' cookie, which
only the local test build honours. A Google sign-in can't run in a browser test; the landing it goes through is the
same, and the callback's choice is covered by `modules/auth`'s unit tests.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-544
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

The brand-first website (#565) changed what some of these see, and their scenarios say so: every sign-in that asks for
no page, a new account's included, now lands home on the brand roadmap at `/journey` (the 30-minute rule now decides only
whether a new account is recorded as signed up), `/journey` is Your brand roadmap, and the menus are brand first (*My
brand*, *Tools for X*, *Account*), the phone's bar Roadmap, Brand book, Coach and More. My brand's menu (#630) then named
and ordered its places (Roadmap and Brand coach, then Brand Book, Discovery, Analysis, Calendar and Content
), and the phone's bar became Roadmap, Brand Book, Discovery, Analysis and More. My Channels (#676) then
took *Tools for X*'s place: Report, X with its places under it, LinkedIn and Instagram. The roadmap's own
scenarios are [565-brand-first-website.md](565-brand-first-website.md), and the menu's
[630-my-brand-menu.md](630-my-brand-menu.md).

## S544-01 · happy

- Given the brand book is on
- When a person signs up with their email and confirms it from the email
- Then they land on Your brand roadmap, signed in (#565; before it, Start your brand book)
- And their account is recorded as signed up exactly once, at the stage signed_up
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-02 · happy

- Given an account that already exists, signed in
- When it opens the dashboard's Overview
- Then the sidebar is brand first, with Roadmap its first link (#565)
- And a Get your brand book card leads to the roadmap, which shows Start here
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-03 · happy

- Given a person who agreed and began their tests
- When they open the roadmap from the dashboard's sidebar
- Then the start is Done and the tests are the current step, with Continue your tests
- And Continue your tests opens their tests, the five while they are on (#635), inside the dashboard's menus, with My
  Tests current in the sidebar's My brand group (#565, #630)
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-04 · happy

- Given a person signing up from /signup?next=/connect, as the extension sends them
- When they confirm their email
- Then they land on /connect, the page they asked for
- And their account is still recorded as signed up, once
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-05 · happy

- Given a person who finished all four tests
- When they open Brand Book
- Then the tests are Done and the interview is the current step
- And its button opens the interview once that page is built; until then it says the step opens soon, and neither it
  nor the step is a link
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-06 · invalid

- Given a sign-up's confirmation link whose next was changed to another site
- When the person opens it and confirms
- Then they land on Your brand roadmap on this site, never the other one (#565)
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-07 · invalid

- Given a signed-in account that already has a brand profile
- When it opens the landing with a next of javascript:, a relative address, nothing, or 3,000 characters
- Then each lands home, on the brand roadmap, as if no page was asked for (#565)
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-08 · invalid

- Given a signed-in person
- When they open an address under Brand Book that names no page
- Then the site's not-found page answers with a 404
- And My brand's tabs, on a phone on a page of My brand (the journey shows none, #736), link only to pages that
  answer, the others shown as Soon (#565)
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
- And once back online, a reload and Confirm and continue land them on Your brand roadmap (#565)
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-11 · error

- Given a person signing in with Google
- When Google refuses, or the code it sends back is bad
- Then they are back on sign-in with the message, not signed in
- And Brand Book sends them to sign in
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-12 · security

- Given a signed-in account that already has a brand profile
- When it opens the landing with a next of https://evil.example, //evil.example, /\evil.example or /.//evil.example
- Then each lands on this site's brand roadmap, never another site (#565)
- And a new account given //evil.example lands on its brand roadmap too, on this site
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-13 · security

- Given a visitor who isn't signed in
- When they open the landing, then Brand Book
- Then the landing sends them to sign in, recording nothing, and Brand Book does too
- And after signing in they are back on the roadmap, Brand Book's page
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-14 · security

- Given the brand book switched off
- When a person signs up and confirms their email
- Then they land on the dashboard, as before, with nothing of the brand in the sidebar, the phone's bar or More, and
  no card; only the footer's Services column still links the public page about the service (#687)
- And /journey answers 404, and nothing is recorded for them
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-15 · security

- Given two people, one who started their brand book and one who didn't
- When each opens Brand Book
- Then the first sees Take your tests and the second Start here: each only their own journey
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-16 · empty

- Given a person who never started
- When they open Brand Book
- Then it says calmly that they haven't started, with Start your brand book as the one button
- And every later step waits, Next or Not open yet (#565), with no link, the note says Brand insight, not a
  psychological assessment, and the extension is offered as optional
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-17 · empty

- Given an account with nothing of the brand book on its dashboard yet
- When it starts, and later its brand book is ready
- Then the card first offers Get your brand book, then names the next step, Take your tests, with Open your roadmap
- And once the brand book is ready the card is gone
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-18 · cancel

- Given a new account on its roadmap, which opens Start your brand book
- When the person leaves the start from the header's Dashboard
- Then they land home, on Your journey (#736; before it, the dashboard), and the dashboard's Overview, opened from the
  menu, offers the Get your brand book card
- And nothing is started: the stage is still signed_up
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-19 · cancel

- Given a new account that landed on its roadmap
- When the person signs out without starting, and signs in again with their password
- Then they land on the roadmap again, at Start here (#565; before it, the dashboard)
- And the sign-up is still recorded only once
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-20 · a11y

- Given the dashboard with Brand Book and its card, Brand Book empty and on its way, and the tests in its menus
- When axe checks each, in light and in dark mode
- Then it finds no serious or critical accessibility violation
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-21 · a11y

- Given a person on the dashboard using the keyboard only
- When they press Tab through the page
- Then Roadmap comes before Overview in the sidebar, Overview reached once My Channels and X are open (#676), and
  Enter on Roadmap opens it (#565)
- And Tab reaches Start your brand book, and Enter opens the start
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-22 · browser

- Given a 390 px phone with a touch screen
- When a person opens the dashboard
- Then Journey comes first in the bottom bar, and More begins with My brand's other places, Calendar first (#565,
  #630; the brand coach left the menu for Xomoni, #748)
- And tapping Journey opens it, fitting the screen with no sideways scrolling, Journey marked current
- Test: apps/web/e2e/my-brand-book.spec.ts

## S544-23 · persistence

- Given a person in the middle of their tests
- When they reload the roadmap, open it in a second tab, and sign out and in again, landing on it (#565)
- Then each time it shows Continue your tests, and the dashboard's card names the same next step
- Test: apps/web/e2e/my-brand-book.spec.ts
