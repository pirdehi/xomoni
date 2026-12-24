---
task: 760
title: 'Brand Book: your brand book as an empty book, filled step by step, with Premium locked'
crud: read
---

# Your brand book as an empty book

*Brand Book* in the dashboard's menus always opens its own page (#760). Before this change, `/book` silently sent a person to the step they were on, so it looked as if nothing happened. Before the analyses, the page now shows the book as an empty book, titled *Your brand book*:

- **The steps that fill it.** Goal and consent, Discovery, Interview, Analysis, then Write your book. Each step is either done, current with its one way on, or waiting, and says how many sections it fills (2, 5, 4 and 9, then all 20 written). On the five tests, Discovery says how many of the five are finished.
- **The open book.** A blank cover on one page and the twenty sections on the other. Each section is either *Ready* (its inputs are gathered) or marked with the step it needs. A bar says how many are ready, such as *2 of 20 sections ready*. The book is still written all at once, after the analyses.
- **The Premium edition, locked.** It says what Premium adds and its terms, and offers *Unlock Premium*, *Coming soon*, which leads to the plans. None of Premium's chapters is named.

Once the analyses are done, the page is the book's own (#543): *Create my brand book*, then the book to read, with Premium under it. The book's other pages (edit, versions, print) still send a person to their step.

The data is the person's own progress, which the page only reads (`read`). Opening it records nothing.

The tests run against the local stack with the synthetic seeds' made-up tests and the fake brand AI. `playwright.config.ts` turns the brand book and the five tests on (`BRAND_TESTS_V2=on`). A person gets as far as a test needs through the database's own functions, as themselves.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-760
```

## S760-01 · empty · read

- Given a person who never started their brand book
- When they choose *Brand Book* in the sidebar
- Then the brand book's address stays on the outline: *0 of 20 sections ready*, no section ready, and Goal and consent the step, *Next*
- And its one way on, *Start your brand book*, opens the start page
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-02 · happy · read

- Given a person who gave their goal and agreed to the consent, and took no test
- When they choose *Brand Book* in the sidebar
- Then *Brand Book* is marked current, the first step is done, *2 of 20 sections ready*, and Discovery is the step
- And *Take your tests* opens the five tests' consent, *Before your five tests*
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-03 · happy · read

- Given a person with two of the five tests finished
- When they open the brand book
- Then Discovery says *2 of 5 tests finished*, and *Continue your tests* opens the five tests
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-04 · happy · read

- Given a person whose tests are done, with no interview yet
- When they open the brand book
- Then Discovery is done, *7 of 20 sections ready*, and *Start your interview* opens their interview
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-05 · happy · read

- Given a person whose interview is done, with no analyses yet
- When they open the brand book
- Then the interview is done, *11 of 20 sections ready*, and *See your analyses* opens their analyses
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-06 · happy · read

- Given a person whose tests are done
- When they read the book's contents
- Then each of the twenty sections, in the book's order with its number, is *Ready* or names the step it needs: seven ready, four needing the interview, nine needing the analyses
- And each step says what it fills: 2, 5, 4 and 9 sections, then *Writes all 20*
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-07 · happy

- Given a person whose analyses are done, with no book yet
- When they open the brand book
- Then the page offers *Create my brand book* as before, with no outline, and Premium under it
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-08 · happy · read

- Given a person whose book is made
- When they open the brand book
- Then they read *My brand book* with its contents, with no outline, and Premium under it
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-09 · happy

- Given a person on the outline
- When they read the Premium edition
- Then it holds only what Premium adds, *Unlock Premium*, *Coming soon* and its terms; its chapters are grey bars named *Premium chapters, locked until you unlock Premium*, with no chapter's name
- And its one link leads to the plans, `/pricing`
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-10 · invalid

- Given a person whose tests are done, who agreed to an earlier version of the consent
- When they open the brand book
- Then Goal and consent is the step again, with *Review and agree again* to the start page, while Discovery stays done: *5 of 20 sections ready*
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-11 · invalid

- Given a person with four of the five tests finished
- When they open the brand book
- Then Discovery is still the step, saying *4 of 5 tests finished*, the interview is *Waiting* with no link, and the outline has one link only
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-12 · invalid

- Given a person before their tests
- When they open the book's editor, its versions or its print view
- Then each sends them to the five tests, as before, while the brand book's own address shows the outline
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-13 · error

- Given the site's scripts failing to load
- When a person before their tests opens the brand book
- Then the outline the server sent shows whole: the bar, the twenty sections and Premium
- And its way on still opens the five tests
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-14 · error

- Given a person on the outline whose session then ends
- When they open the step's way on
- Then they are asked to sign in, and after signing in the five tests open
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-15 · error

- Given the site's quick page loads (Next.js's `RSC` requests) failing on the network
- When a person follows the outline's way on
- Then the five tests still open, loaded whole
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-16 · security · read

- Given a visitor who isn't signed in
- When they open `/book`
- Then they are sent to sign in, with nothing of a book shown, and after signing in they are back on their brand book's outline
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-17 · security · read

- Given the brand book switched off for a person
- When they open `/book`
- Then it answers 404, with no outline and no Premium
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-18 · security · read

- Given two people in two browsers, one who agreed and one whose tests are done
- When each opens the brand book
- Then each sees only their own progress: 2 of 20 with *Take your tests*, and 7 of 20 with *Start your interview*
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-19 · empty · read

- Given a person who never started
- When they open the brand book and reload it
- Then no brand profile is made and no brand event is recorded: the outline only reads
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-20 · cancel

- Given a person before their tests, on the outline
- When they follow its way on to the five tests' consent, then go Back
- Then the outline is as it was, the person is still at `started`, and no consent to the five tests was given
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-21 · cancel

- Given a person on the outline
- When they choose *Unlock Premium*, then go Back
- Then the plans page opened, and the outline is back unchanged, Premium still locked
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-22 · a11y

- Given a person on the outline, using the keyboard alone
- When they Tab to the step's way on and press Enter
- Then the five tests open
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-23 · a11y

- Given a person on the outline
- When a screen reader reads it, in light and then in dark chosen under Appearance
- Then its parts are named (the steps, each step's heading, the book's Contents, Premium's heading, the bar *Sections ready* out of 20), and axe finds no serious violation in either
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-24 · browser

- Given a 390 px phone with a touch screen
- When a person taps *Brand Book* in the dashboard's bar
- Then the outline opens with *Brand Book* marked current, nothing is wider than the screen at 390 or 360 px, its way on and *Unlock Premium* are at least 44 px tall, and tapping the way on opens the five tests
- Test: apps/web/e2e/brand-book-outline.spec.ts

## S760-25 · persistence · read

- Given a person with one of the five tests finished
- When they reload the outline and open it in a second tab, then finish another test and reload
- Then each shows *1 of 5 tests finished*, and after the second test *2 of 5 tests finished*
- Test: apps/web/e2e/brand-book-outline.spec.ts
