---
task: 623
title: A page's main heading that names Xomoni shows the logotype, /install's
crud: none (a heading: nothing is saved)
---

# A page's main heading that names Xomoni shows the logotype

The founder asked on 2026-12-07, after #613, for the page headings that name Xomoni to show the logo too (#623, [ADR-0054](../adr/0054-the-logo-is-a-chromosome-figure-in-four-colours.md)). The heading of `/install` now writes the name as the logotype. The mark in its four colours stands for the X, and the letters *omoni* follow in the heading's colour. It is drawn by `shared/ui/logotype.tsx`, as the painted titles are. The console's title has shown the logotype since Sky material (#645), through the header's own logo, so it isn't checked here. Running text, the small titles of cards, steps and dialogs, the legal pages and the name beside X's keep the word.

Nothing is saved here: a heading only shows.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-623
```

CI runs every scenario in Chromium (`e2e`) and, on main, again in Microsoft Edge (`e2e-edge`).

## S623-01 · happy

- Given a visitor
- When they open /install
- Then its heading is Install and the logotype: the mark in four colours for the X, then omoni in the heading's colour
- And the logotype has its own proportions, its baseline on the heading's
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-02 · happy

- Given a visitor on another page
- When they follow the footer's Install the extension
- Then the heading is the same as when the page is opened directly
- And the mark is at least 16 pixels tall
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-03 · happy

- Given a signed-in person
- When they open /install
- Then they see the same heading, at the same size
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-04 · happy

- Given a visitor on /install
- When they open the sign-in window from the header
- Then its title and the page's heading draw the same two pictures: the mark's colour file and the letters
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-05 · invalid

- Given a visitor on /install
- When they read the rest of the page
- Then only its heading has the logotype, and the page's text says Xomoni in words
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-06 · invalid

- Given a visitor on the home page
- When they open Safety on X
- Then On X, Xomoni always and On X, Xomoni never say the name in words: the mark never stands beside X's name
  (ADR-0054, decision 6)
- And the home page has no logotype in its content
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-07 · invalid

- Given a visitor
- When they open /terms and /privacy
- Then their headings, What Xomoni is and Your Xomoni account among them, say the name in words, with no logotype
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-08 · error

- Given a visitor whose browser can't load the mark's file
- When they open /install
- Then the heading keeps its size and shows the letters
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-09 · error

- Given a visitor whose browser can't load the letters' file
- When they open /install
- Then no block stands where the letters would be, and the heading keeps its size
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-10 · error

- Given a visitor on a network that is slow to send the logotype's files
- When /install's heading shows, and then the files arrive
- Then nothing in the heading moves
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-11 · security

- Given a visitor on /install
- When the logotype shows
- Then its files come from xomoni.com itself
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-12 · security

- Given a visitor on /install
- When the logotype shows
- Then it adds no id and no drawing to the page, so no copy of it can meet another
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-13 · security

- Given a signed-in person who chose Dark under Appearance
- When they open /install
- Then the letters are light, as the logotype for dark grounds has them, and the mark keeps its four colours: never one
  flat colour on a dark ground (ADR-0054, decision 6)
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-14 · empty

- Given a visitor whose browser has JavaScript off
- When they open /install
- Then its heading shows the mark and the letters
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-15 · empty

- Given a visitor
- When the server sends /install
- Then its h1 already holds the logotype, and the word once, out of sight
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-16 · cancel

- Given a visitor on /install
- When they open the sign-in window and close it with Escape
- Then the heading is where it was, as it was
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-17 · cancel

- Given a visitor who went from /install to another page
- When they press the browser's Back
- Then the heading shows the logotype again
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-18 · a11y

- Given a visitor, and then a signed-in person who chose Dark
- When axe checks /install
- Then it finds no serious violation
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-19 · a11y

- Given a person using a screen reader, and then one whose system forces its own colours
- When they open /install
- Then the heading is named Install Xomoni, the name in words, with no image in it
- And in forced colours the letters take the system's text colour, and stay readable
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-20 · browser

- Given a visitor on a phone
- When they open /install
- Then the heading fits, the logotype keeps its proportions and colours, and its mark is at least 16 pixels tall
- And nothing scrolls sideways
- Test: apps/web/e2e/headings-logotype.spec.ts

## S623-21 · persistence

- Given a visitor on /install
- When they reload
- Then the heading still shows the logotype in four colours
- And the browser's tab still reads Install · Xomoni, in words
- Test: apps/web/e2e/headings-logotype.spec.ts
