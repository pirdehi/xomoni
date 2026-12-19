---
task: 565
title: 'Brand-first website: the brand roadmap is home after sign-in, My brand first in the menu, mobile first'
---

# The brand-first website

With the brand book on, the brand roadmap is home (#565). A sign-in that asks for no page lands on Your brand roadmap at
`/brand`: an email sign-up's confirmation, a Google sign-in, a password sign-in and the code after it, for every account
at every stage. A page the sign-in asked for still wins. A password sign-in is never recorded as a sign-up. The roadmap
shows eight steps, each with what it gives, how long it takes and its status (Done, Now, Next, or Not open yet):

1. the goal and consent;
2. the tests: while the five tests are on, as `playwright.config.ts` has them, the five, each with its level and
   progress, and the four first tests a person began under _Your earlier tests_, with their results and no Retake
   (#635, [635](635-five-tests-journey.md)); with the five off, the four tests, each a sub-step with its status, its
   result and Retake, which the unit tests prove;
3. the interview with the brand AI;
4. the three analyses;
5. the 20-section brand book;
6. the visual identity;
7. the goals and 90-day plan, both milestones inside the book;
8. content help on LinkedIn and X, which isn't open yet.

There is one primary button, for the step to do now. Once the book is ready, home shows the brand at a glance first
(#566's card) and what comes next. The menu is brand first: the roadmap and the brand coach, then _My brand_ (My Brand
Book, Discovery, Analysis, Calendar and Content, as #630 named and ordered them), then _My Channels_ (#676:
Report, X with every place about X under it, LinkedIn and Instagram), then _Account_. Every old address still works. On a phone, a bottom bar holds Roadmap, Brand Book, My
Tests, Analysis and More (#630), with touch targets of at least 44 px and nothing wider than a 360 px screen. While
the brand book is off for the person, the dashboard is as it was.

The tests run against the local stack. People at each point of the way are made through the database's own functions as
themselves (`apps/web/e2e/support/brand-roadmap.ts`), and the brand AI is the fake one. `playwright.config.ts` turns the
brand book on; a test turns it off for its own browser with the tests' cookie, which only the local test build honours.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-565
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S565-01 · happy

- Given an account that exists and never started its brand book
- When it signs in with its password, asking for no page
- Then it lands on Your brand roadmap: step 1 of 7, Your goal and consent, is Now, with Start your brand book as the
  page's one primary button
- And all eight steps are listed with how long each takes, content help on LinkedIn and X is Not open yet, and nothing
  is recorded for the account
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-02 · happy

- Given a person who agreed, finished the archetype test and began the Big Five
- When they sign in
- Then step 2 is Five tests, the five tests being on (#635), and lists the four tests they began as their earlier tests:
  Archetypes done with See results and no Retake, Personality (Big Five) in progress with how many are answered and
  Continue
- And Continue your tests, step 2 of 7, opens the five tests
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-03 · happy

- Given a person whose brand book is ready
- When they open the roadmap
- Then it shows Your brand at a glance first, #566's card, with their primary archetype and Open your brand book
- And What comes next follows it, saying content help on LinkedIn and X isn't open yet, its Ask Xomoni opening
  Xomoni's window over the page (#748); all seven steps are done, and step 6's See your visual identity opens the book
  at its Visual direction section
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-04 · happy

- Given a signed-in person on the dashboard
- When they look at the sidebar
- Then it is brand first: Journey (the brand coach left the menu for Xomoni, #748), then My brand, open (Brand Book,
  Discovery, Analysis, Calendar, Content and Cloud, #630), then My Channels, closed until opened (#676: Report, X, which holds every other place
  of the dashboard about X, LinkedIn and Instagram), then Account (Browsers, Settings, Your account)
- And every old address of the dashboard still answers, and each place opens, X's after opening My Channels and X, and
  is marked current
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-05 · happy

- Given a person with their three analyses made
- When they open the roadmap
- Then step 4 lists the archetype, personality and professional analyses, each Made with a link to read it
- And the book is Now, the visual identity and the 90-day plan say they are part of the brand book, with no link yet,
  and Make your brand book opens the book's page
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-06 · invalid

- Given an account signing in from /login with a next of https://evil.example/phish
- When it signs in
- Then it lands home, on Your brand roadmap on this site, never the other one
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-07 · invalid

- Given an account signing in from /login?next=/dashboard/activity
- When it signs in
- Then it lands on Activity, the page it asked for, not on the roadmap
- And the landing given /welcome goes there too
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-08 · invalid

- Given a person who finished all four tests under a consent that has since changed
- When they sign in
- Then step 1 is Now again, with Review and agree again
- And their four tests are still listed as done, as their earlier tests, with no Retake
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-09 · invalid

- Given a signed-in person
- When they open /brand/roadmap, /brand/overview, /dashboard/roadmap or /dashboard/my-brand
- Then each shows the site's not-found page, the brand's with a 404 status
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-10 · error

- Given a person on the sign-in page
- When the network is down as they sign in
- Then the form says something went wrong, and they stay on sign-in
- And once back online, signing in lands them on the roadmap
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-11 · error

- Given a browser whose session cookie can't be read
- When it opens the landing
- Then the landing never fails: it goes on, and the person is asked to sign in
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-12 · error

- Given a person on their roadmap whose session then ends
- When they follow Continue your tests
- Then they are sent to sign in, and once signed in they are back on the five tests, the page they asked for
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-13 · security

- Given a visitor who isn't signed in
- When they open /brand
- Then they are sent to sign in, seeing nothing of the roadmap, and come back to it after signing in
- And nothing is recorded for the account
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-14 · security

- Given two people, one midway through their tests and one who never started
- When each opens their roadmap, and the second opens the first one's result
- Then each sees only their own progress, and the other's result is not found
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-15 · security

- Given a person who deleted all their brand data
- When they sign in again with their password
- Then they land on the roadmap at Start here, their tests not started and no earlier tests listed
- And no brand profile is made for them again
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-16 · happy

- Given the brand book switched off for a person
- When they sign in
- Then they land on the dashboard exactly as before: its four groups, no My brand or My Channels, and the phone's bar
  Overview, Insights, Comments and More
- And /brand answers 404
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-17 · empty

- Given a person who never started
- When they open the roadmap
- Then 0 of 7 steps are done, the five tests are Not started with no earlier tests (#635), and the three analyses Not
  made yet
- And the visual identity and the 90-day plan say which sections of the book will hold them, and there is no glance
  yet
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-18 · empty

- Given a person who has just signed up
- When they confirm their email
- Then they land on their roadmap at Start here, with nothing yet
- And their account is recorded as signed up once, at the stage signed_up
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-19 · cancel

- Given a person whose archetype test is done, listed among their earlier tests while the five tests are on (#635)
- When they follow its See results from the roadmap and press Retake there
- Then a dialog says their earlier result is kept, and Cancel closes it with no new take, the test still done on the
  roadmap
- And Retake the test opens a new take
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-20 · cancel

- Given a person who never started
- When they press Start your brand book and go back without agreeing
- Then the roadmap is as it was: step 1 Now and nothing done
- And nothing is kept for them
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-21 · a11y

- Given the roadmap of a person who never started, then of one midway through their tests
- When axe checks it in light and in dark mode, at 1,280 px and at 390 px
- Then it finds no serious or critical accessibility violation
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-22 · a11y

- Given a person on the roadmap using the keyboard only
- When they press Tab through the page
- Then the one primary button comes before the first step's link, and every status is said in words
- And Enter on Start your brand book opens the start page
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-23 · browser

- Given a 360 px phone with a touch screen
- When a person midway through their tests opens their journey
- Then the bottom bar holds Journey, Brand Book, Discovery, Analysis and More (#630), with Journey current, and
  More lists the rest under My brand, My Channels and Account; the journey has no tabs, its map coming first (#736)
- And the bar, the primary button, each test's buttons and More's items are at least 44 px tall, and no page scrolls
  sideways: the journey, Calendar opened from More, the tests, a test, Content and the dashboard
- Test: apps/web/e2e/brand-roadmap.spec.ts

## S565-24 · persistence

- Given a person with a test in progress, their roadmap open in two tabs
- When they finish the test elsewhere, reload each tab, then sign out and in
- Then each tab, and the roadmap they land on after signing in, shows the test done and Continue your tests
- Test: apps/web/e2e/brand-roadmap.spec.ts
