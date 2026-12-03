---
task: 566
title: 'Visual identity in the brand book: named fonts, the palette checked, and your brand at a glance'
---

# Visual identity in the brand book

The brand book's *Visual direction* settles the person's visual identity (#566). Its palette is checked: the darkest and lightest colours, the text and background neutrals, must reach WCAG AA's 4.5:1 for body text, and a pair that doesn't is said calmly with the nearest colour that would read. Its two fonts, one for headings and one for body text, come from fifteen open-licensed families that xomoni.com serves itself, so no browser asks a font service; each is drawn as a specimen in itself, in the book, its editor (where the person picks from the same list), its versions and its print view. *Your brand at a glance*, on My Brand Book's overview once the book is ready, shows the primary archetype, the personality in a line, the palette, the two fonts, the goal and the 90-day plan's first step. The contract and the database refuse any font outside the list, and a stored name is only ever a key into it. Everything is behind the `BRAND_BOOK` switch, and every page says it is brand insight, not a diagnosis.

The tests run against the local stack with the synthetic seed's made-up tests and prompts, and the fake AI that `playwright.config.ts` runs the site with (`BRAND_AI_FAKE=1`): its visual section has five colours, Ink and Paper at 14:1, and Fraunces and Inter. A person reaches their analyses, or their made book with a visual identity (`e2e/support/brand-book.ts`'s `identitySection`), through the database's own functions, as themselves.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-566
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S566-01 · happy

- Given a person whose three analyses are ready
- When they press Create my brand book and the brand AI writes the twenty sections
- Then Visual direction shows five colours and says Ink on Paper reads at 14.0:1, above the 4.5:1 WCAG AA asks
- And it shows Fraunces for headings and Inter for body text, each drawn in itself from a font the browser loaded,
  with why it fits, and no request reached a font service
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-02 · happy

- Given a person whose book has a palette and two fonts
- When they open the editor on Visual direction, pick Playfair Display for headings and Source Sans 3 for body text,
  write why the body font fits, change a colour and press Save changes
- Then the editor's specimens follow each pick as it is made
- And the book shows the two new fonts drawn in themselves, the new colour and the why, and the new version holds them
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-03 · happy

- Given a person whose book is ready
- When they open My Brand Book's overview
- Then Your brand at a glance shows their primary archetype, their personality in one line, their goal and the first
  step of their 90-day plan, their five colours with Text on background: 14.0:1, easy to read, and Fraunces and
  Inter drawn in themselves
- And Edit your colours and fonts opens the editor on Visual direction
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-04 · happy

- Given a person whose book has a palette and two fonts
- When they open the print view
- Then Visual direction shows the two fonts as specimens and the palette with its check
- And on paper the specimens keep their own font and the swatches their colour
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-05 · invalid

- Given a person whose palette's text, Stone, reads at 3.0:1 on Paper
- When they read their book and their glance card
- Then the book says calmly that Stone on Paper is 3.0:1, that body text reads best at 4.5:1 or more, and which darker
  Stone would read, with no button; the glance card says the contrast is to check, with a link to the suggestion
- And in the editor, Use takes the suggestion, the check says the text reads well, and the saved book keeps the new
  colour
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-06 · invalid

- Given a person editing their fonts
- When they open either font's list, or try to save a version with Comic Sans MS through the database
- Then each list holds the fifteen fonts only, grouped as Serif, Sans serif and Distinctive
- And the database refuses the version, which is never kept
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-07 · invalid

- Given a person writing why their heading font fits
- When they write HTML, then more than 2,000 characters
- Then the field says Plain text only, with no HTML tags, then At most 2000 characters
- And Save changes stays off and Visual direction is marked to fix; nothing is saved
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-08 · invalid

- Given a person editing their palette
- When they type a colour as a CSS value, `#000; background: url(x)`
- Then the field says A colour is #RRGGBB and Save changes stays off
- And the contrast check reads only the colours that are #RRGGBB, and the typed value never reaches a style
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-09 · error

- Given a person with 16 brand AI requests left today
- When they create their book
- Then the making stops at Visual direction and says to come back tomorrow, with that section failed as the day's
  limit
- And the next day the book goes on and Visual direction has its five colours and its two fonts
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-10 · error

- Given a person who picked Oswald for headings
- When they press Save changes and the network fails
- Then the editor says it couldn't save, to check the connection and try again, and keeps Oswald; nothing is saved
- And Try again, back online, saves it and the book shows Oswald
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-11 · error

- Given a person whose book names Fraunces for headings
- When the browser can't load the font files
- Then each specimen still shows the font's name and its sample, readable in a fallback serif
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-12 · security

- Given a person reading their book's fonts
- When the page draws them
- Then every font file comes from xomoni.com's own `/_next/static/media/`, and no request reaches Google Fonts or any
  other font service
- And a page that draws no brand book, such as the tests, declares none of the book's fonts
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-13 · security

- Given two people with their own books, one in violet with Oswald and Lora
- When the other opens their overview
- Then their glance card shows only their own palette and fonts, never the other person's
- And the owner's card shows their own
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-14 · security

- Given a person with a made book
- When a version is saved through the database with a font that carries CSS, a style riding along, or a font
  service's address
- Then the database refuses each, and no version is kept
- And a valid version shows only fonts of the list, and nothing of what was refused reaches the page
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-15 · empty

- Given a person whose book was made before its fonts were named: a palette and no typography
- When they read it, open the overview, then add Fonts in the editor and save
- Then the book shows the palette without specimens, and the glance card the palette without fonts
- And the new block starts on Source Serif 4 and Inter, which the book then shows
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-16 · empty

- Given a person who has taken their tests but has no book yet
- When they open My Brand Book's overview
- Then it shows their next step and no glance card
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-17 · cancel

- Given a person who picked Montserrat for headings
- When they press Cancel and Leave without saving
- Then the book still shows Fraunces, never Montserrat, and no version is made
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-18 · cancel

- Given a person whose palette's text doesn't read
- When they press Use for the suggestion, then type the old colour back
- Then the editor says 1 section changed, then No changes yet
- And the check says the contrast is to check again, and there is nothing to save
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-19 · a11y

- Given a person whose book is ready
- When they read Visual direction and their glance card
- Then each font's specimen is a figure named by its role and font, and neither page has a serious accessibility
  violation
- And Open your brand book is reached and followed from the keyboard
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-20 · a11y

- Given a person in the editor on Visual direction
- When they pick a body font with the keyboard alone, typing its first letters, and save with Enter
- Then every field is named, the specimen follows the font, and the editor has no serious accessibility violation
- And the saved book keeps the font they picked
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-21 · browser

- Given a person on a 390 px phone
- When they read Visual direction, their glance card and the editor
- Then the two specimens stack one above the other, and no page scrolls sideways
- Test: apps/web/e2e/brand-visual-identity.spec.ts

## S566-22 · persistence

- Given a person who saved EB Garamond for headings
- When they reload, and sign in again in another browser
- Then the book and the glance card show EB Garamond
- And the earlier version still shows Fraunces
- Test: apps/web/e2e/brand-visual-identity.spec.ts
