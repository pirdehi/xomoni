---
task: 613
title: The name in the painted windows' titles is the logotype, the mark standing for the X
crud: none (a title: nothing is saved)
---

# The name in the painted windows' titles is the logotype

The founder saw *Sign in to Xomoni* on 2026-12-06 with the name in the hero's italic and a plain letter X, and asked for the X to be the logo: the brand's identity was not followed (#613, [ADR-0054](../adr/0054-the-logo-is-a-chromosome-figure-in-four-colours.md)). In every painted title, the sign-in and sign-up windows, `/welcome` and the console's sign-in, the name is now the logotype. The mark in its four colours stands for the X, then come the letters *omoni* in the title's ink, with the logotype's own proportions and its baseline on the title's. It is never slanted or underlined, and screen readers still read the word.

Nothing is saved here: a title only shows.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-613
```

CI runs every scenario in Chromium (`e2e`) and, on main, again in Microsoft Edge (`e2e-edge`).

## S613-01 · happy

- Given a visitor on the home page
- When they open the sign-in window from the header
- Then its title is Sign in to and the logotype: the mark in red, yellow, green and blue for the X, then omoni in the
  title's ink
- And no word of it is in italic or over the squiggle
- And the logotype has its own proportions, its baseline on the title's
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-02 · happy

- Given a visitor with the sign-in window open
- When they go on to Create an account
- Then the title is Create your, the logotype, then account in italic over the squiggle
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-03 · happy

- Given a visitor
- When they open /login and /welcome directly
- Then each page's h1 shows the logotype for the name, in four colours, with no italic word
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-04 · happy

- Given a member of the team
- When they open the console's sign-in, /product/login
- Then its title is the logotype, then console in italic over the squiggle
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-05 · invalid

- Given a visitor
- When they open /forgot-password and an emailed link's page
- Then Reset your password and Confirm your email address keep their words, with their italic last word
- And neither has a logotype
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-06 · invalid

- Given a visitor with the sign-in window open, and then the console's sign-in
- When they read the window's text
- Then New to Xomoni?, This is your Xomoni account, For Xomoni's team and Sign in with your Xomoni account. say the name
  in words
- And the logotype is only in the title
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-07 · invalid

- Given a visitor with the sign-in window open
- When the logotype is measured
- Then it is the logotype's width for its height, and so are the mark and the letters
- And none of it is turned, slanted or under the squiggle
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-08 · error

- Given a visitor whose browser can't load the mark's file
- When they open the sign-in window
- Then the title is still named Sign in to Xomoni, keeps its size, and shows the letters
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-09 · error

- Given a visitor whose browser can't load the letters' file
- When they open the sign-in window
- Then no block of ink stands where the letters would be, and the title keeps its name and its size
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-10 · error

- Given a visitor on a network that is slow to send the logotype's files
- When they open the sign-in window and the files arrive
- Then the title already had the logotype's size before them: nothing in it moves
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-11 · security

- Given a visitor
- When the sign-in window shows the logotype
- Then its files come from xomoni.com itself, and the page's policy blocks nothing
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-12 · security

- Given a visitor with the sign-in window open over the home page, whose painting is in the page too
- When the logotype is in the title
- Then it adds no id and no drawing to the page: the mark's gradients stay in its file, so no copy can meet another
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-13 · security

- Given the system in dark mode
- When the sign-in window opens
- Then the mark keeps its four colours on the window's light sky, never one flat colour on a dark ground (ADR-0054,
  decision 6)
- And the letters are in the same ink as in light mode
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-14 · empty

- Given a visitor whose browser has JavaScript off
- When they open /login
- Then its title shows the mark and the letters
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-15 · empty

- Given a visitor
- When the server sends /login
- Then its h1 already holds the logotype, the mark and the letters, and the word once, out of sight
- And the word Xomoni never shows before the logotype
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-16 · cancel

- Given a visitor with the sign-in window open
- When they go to Create an account and back to Sign in
- Then each time one logotype shows, in the open window's title, and none is left over
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-17 · cancel

- Given a visitor with the sign-in window open
- When they press Escape, and then Sign in again
- Then the window and its logotype are gone, and opening it again shows the logotype again
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-18 · a11y

- Given the system in light mode, and then in dark mode
- When axe checks the sign-in window, the console's sign-in and /welcome
- Then it finds no serious violation
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-19 · a11y

- Given a person using a screen reader, with the sign-in window open
- When it reads the window
- Then the dialog and its heading are named Sign in to Xomoni, the name in words
- And the mark and the letters are pictures it skips: the heading holds no image
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-20 · a11y

- Given a person whose system forces its own colours, as Windows' high contrast does
- When the sign-in window opens
- Then the letters take the system's text colour, as the rest of the title does, and stay readable
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-21 · browser

- Given a visitor on a phone
- When they open /login and the console's sign-in
- Then the title wraps before the logotype, never inside it, and the logotype keeps its proportions and colours
- And nothing scrolls sideways
- Test: apps/web/e2e/title-logotype.spec.ts

## S613-22 · persistence

- Given a visitor on /login
- When they reload
- Then the title still shows the logotype in four colours
- And the browser's tab still reads Sign in · Xomoni, in words
- Test: apps/web/e2e/title-logotype.spec.ts
