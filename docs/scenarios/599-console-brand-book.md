---
task: 599
title: 'Xomoni’s own brand book in the console: logo, colours, fonts and rules'
---

# Xomoni's own brand book in the console

The super-admin console has a page for Xomoni's own visual identity, _Brand book_ in its sidebar, at `/product/brand-book` (#599). It holds what is decided so far and grows as each part is decided:

- **Logo:** the mark and the logotype, in colour and in one colour, on a light or a dark ground. The ground is in the address (`?ground=dark`), so a link, a reload and the browser's Back keep it. Each version has its SVG to download, and a link opens the whole pack (SVG, PNG and PDF) on GitHub. The mark is also shown down to 16 pixels.
- **Colours:** the logo's four colours and its ink, and the interface's colours. Each has its name, its hex and RGB values, where it is used, how it reads on white and on ink, and _Copy_.
- **Typography:** the typefaces in use today, each drawn in itself from a font xomoni.com serves.
- **Rules**, **To decide** (what the identity leaves open) and **Not written yet** (the parts to come, each named).

Only a super-admin sees the page, as every console page. The logo's files themselves are public, as they are in the repository.

The tests run against the local stack, with a super-admin made as the maintainer makes one (ADR-0048).

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-599
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S599-01 · happy

- Given a super-admin in the console
- When they choose Brand book in the sidebar
- Then the page opens at /product/brand-book, Brand book is marked in the sidebar, and the page links its six
  sections: Logo, Colours, Typography, Rules, To decide and Not written yet
- And each link brings its section's heading to the top
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-02 · happy

- Given the brand book, on a light ground
- When the super-admin looks at the logo and presses Download SVG under Logotype, colour
- Then four versions show, each drawn: the mark and the logotype in colour, then in black, on white
- And xomoni-logotype-colour.svg downloads, an SVG with no script in it
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-03 · happy

- Given the brand book
- When the super-admin chooses Dark ground
- Then the address ends in ?ground=dark, and the four versions for a dark ground show on the logo's ink: the mark in
  colour, the logotype with white letters, then both in white
- And the page stays where it was, without jumping to the top
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-04 · happy

- Given the brand book's colours
- When the super-admin presses Copy under Red
- Then the clipboard holds #F04438, and the page says Copied #F04438.
- And Red shows its values, #F04438 and rgb(240, 68, 56), where it is used, and how it reads on white and on ink
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-05 · happy

- Given the brand book's typography
- When the fonts have loaded
- Then four typefaces show, Outfit Medium, Gloock, Onest and Vazirmatn, each with a line drawn in that typeface, its use and its license
- And every font came from xomoni.com
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-06 · invalid

- Given a link to the brand book with a ground it doesn't know, ?ground=purple
- When a super-admin opens it
- Then the logo shows on the light ground, with Light ground chosen
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-07 · invalid

- Given a link with the ground in capitals, ?ground=DARK, or given twice, ?ground=light&ground=dark
- When a super-admin opens it
- Then the logo shows on the light ground: only exactly dark, given first, is the dark ground
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-08 · invalid

- Given a super-admin
- When they open an address under the brand book that doesn't exist, /product/brand-book/logo
- Then the site's own 404 answers, with a 404 status
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-09 · invalid

- Given the brand book's colours
- When the super-admin presses Copy under Blue five times quickly, then Copy under Ink
- Then the page says Copied #121514. once, and the clipboard holds #121514
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-10 · error

- Given a browser that refuses to copy
- When the super-admin presses Copy under Green
- Then the page says The browser didn't allow copying. Select #12B76A and copy it yourself., and doesn't say Copied
- And the value is still on the page as text to select
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-11 · error

- Given the logo's files failing to load
- When a super-admin opens the brand book
- Then each version still has its name, what it is for and its download link, and each picture keeps its name
- And the colours, the typefaces and the rules show as usual
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-12 · error

- Given a browser that fails to load the fonts
- When a super-admin opens the brand book
- Then every typeface still shows its line, its name, its use and its license, in a fallback font
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-13 · security

- Given a signed-out visitor with a link to the brand book on the dark ground
- When they open it
- Then they are sent to the console's own sign-in
- And once a super-admin signs in there, the brand book opens on the dark ground
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-14 · security

- Given an ordinary account, signed in
- When they open /product/brand-book, with or without a ground
- Then the site's own 404 answers, with a 404 status, and nothing of the console shows
- And the logo's files themselves answer anyone, as SVG pictures: they are public in the repository too
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-15 · security

- Given a super-admin on the brand book
- When they change the ground, copy a colour and scroll through the page
- Then no request goes anywhere but xomoni.com and Xomoni's accounts service: no font service, and not GitHub
- And the link to GitHub opens in a new tab that can't reach the console's page
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-16 · empty

- Given a super-admin opening the brand book for the first time
- When the page shows
- Then nothing says Copied and nothing warns: the address has no ground, and the light ground is chosen
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-17 · empty

- Given the brand book
- When the super-admin reads Not written yet and To decide
- Then the five parts to come are named, each labelled Not written yet with what will go there: Voice and tone,
  Imagery and illustration, Layout and spacing, Templates and Motion
- And To decide lists what is open, the two blues first
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-18 · cancel

- Given the brand book on the dark ground
- When the super-admin chooses Light ground again
- Then ?ground= leaves the address, and the versions for a light ground are back
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-19 · cancel

- Given a super-admin who chose Dark ground
- When they press the browser's Back, then Forward
- Then Back shows the light ground again, and Forward the dark one, with the switch following each
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-20 · a11y

- Given a super-admin using only the keyboard
- When they move to the ground's switch, press the right arrow, then Tab, then move to Copy under Red and press Enter
- Then the right arrow chooses Dark ground, Tab lands on the first download link, and Enter copies #F04438
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-21 · a11y

- Given the brand book on each ground, in the light and the dark theme
- When it is checked for accessibility
- Then no serious violation is found, every picture has a name, and every colour is named in words beside its swatch
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-22 · browser

- Given a super-admin on a phone, 390 × 844
- When they open the console's menu and choose Brand book
- Then the brand book opens, its cards one under another, and nothing makes the page scroll sideways on either ground
- Test: apps/web/e2e/console-brand-book.spec.ts

## S599-23 · persistence

- Given a super-admin who chose Dark ground and copied a colour
- When they reload the page, and open the same address in a second tab
- Then both show the dark ground, from the address
- And neither says Copied: that isn't kept
- Test: apps/web/e2e/console-brand-book.spec.ts
