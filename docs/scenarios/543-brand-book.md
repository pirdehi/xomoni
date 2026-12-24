---
task: 543
title: 'The brand book: section-by-section generation, the block editor, versions, PDF print view'
---

# The brand book

Once a person's three analyses are ready, `/book` offers *Create my brand book*. Xomoni's brand AI then writes the book's twenty sections one after another, each its own request, with each section's state and the book's progress shown, and the page shows the book to read with its table of contents (#543, [ADR-0051](../adr/0051-a-trained-domain-only-brand-ai.md), [ADR-0052](../adr/0052-non-clinical-psychometrics.md)). Each section is kept as it is made, so a reload or a closed tab goes on where it stopped and no section is made twice. A failure stops the making calmly with *Try again* for that section, and when the day's requests are used up the page says to come back tomorrow. The editor at `/book/edit` changes the book block by block with plain fields and buttons; saving keeps a new version. Every version is kept at `/book/versions`, and restoring one makes it a new version. *Download PDF* opens `/book/print`: A4 pages with a cover, each section on its own page, and no site chrome, for the browser's Save as PDF. The book's title and the name on its cover are never sent to the brand AI, and every page says it is brand insight, not a diagnosis. Everything is behind the `BRAND_BOOK` switch: off, every page answers 404. Before the analyses, `/book` shows the book's outline, an empty book with the steps that fill it (#760, [760-brand-book-outline.md](760-brand-book-outline.md)), while its other pages send the person to their step.

The tests run against the local stack with the synthetic seed's made-up tests and prompts, and the fake AI that `playwright.config.ts` runs the site with (`BRAND_AI_FAKE=1`): it writes each section in its shape, and plays the brand AI's failures when the person's data holds a marker such as `[[fake-ai:429]]` (`modules/brand-ai/README.md`). A person reaches their analyses, and for the editor, the versions and the print view their made book, through the database's own functions, as themselves; the book is then made, read, edited, restored and printed as a person does.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-543
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S543-01 · happy

- Given a person whose three analyses are ready
- When they follow Go on to your brand book from their analyses, read that the book needs 20 of the 60 brand AI
  requests they have left today, and press Create my brand book
- Then the brand AI writes the twenty sections, one request each, in the book's order
- And the book opens to read, with a table of contents of the twenty sections and today's version, made by the brand
  AI; every section was made once, and the person is at book_ready
- Test: apps/web/e2e/brand-book.spec.ts

## S543-02 · happy

- Given a person whose book is made
- When they press Edit your book, change the title and the name on the cover, change a paragraph of Voice and tone,
  add a list of two items and move it up, and press Save changes
- Then the editor said 2 sections changed, and the title, before saving
- And the book opens with the new title and words as a version edited by them, the earlier version is kept, and the
  person is at book_edited
- Test: apps/web/e2e/brand-book.spec.ts

## S543-03 · happy

- Given a person who edited their made book
- When they open Versions, open the version made by the brand AI, press Restore this version and confirm
- Then the earlier version shows read-only first, with nothing to edit
- And the book shows its words again as a restored version, and the versions are now three: made, edited and restored
- Test: apps/web/e2e/brand-book.spec.ts

## S543-04 · happy

- Given a person whose book is made
- When they press Download PDF on their book, then Download PDF on the print view
- Then the print view has no site header or footer, a cover with the title, the name on the cover, today's date and
  Brand insight, not a diagnosis, and the contents of the nineteen sections after the cover
- And the browser's print dialog opens, the export is recorded and the person is at book_edited; on paper the bar is
  hidden, each section starts a new page, the colour swatches keep their colour and the page is white
- Test: apps/web/e2e/brand-book.spec.ts

## S543-05 · invalid

- Given a person editing their story
- When they empty its paragraph
- Then the field says Write something here, Save changes can't be pressed, and the page says to fix the fields marked
  in red
- And the section is marked to fix in the list of sections, and nothing is saved
- Test: apps/web/e2e/brand-book.spec.ts

## S543-06 · invalid

- Given a person editing their story
- When they type a script tag into its paragraph, then 2,001 characters, then 2,000 that start with a literal <
- Then the first is refused with Plain text only, with no HTML tags, and the second with At most 2000 characters
- And the third is saved whole, exactly as typed
- Test: apps/web/e2e/brand-book.spec.ts

## S543-07 · invalid

- Given a person editing their visual direction's colours
- When they type a colour that isn't #RRGGBB, then #0F766E
- Then the first is refused with A colour is #RRGGBB, and Save changes can't be pressed
- And the second is saved as the colour
- Test: apps/web/e2e/brand-book.spec.ts

## S543-08 · invalid

- Given a person whose story has 40 blocks, one of them a list of 30 items
- When they edit their story
- Then there is no Add a block, and the page says a section holds at most 40 blocks; the list's Add an item can't be
  pressed, and the page says a block holds at most 30 entries
- And deleting a block brings Add a block back
- Test: apps/web/e2e/brand-book.spec.ts

## S543-09 · error

- Given a person whose data makes the brand AI answer that it is busy
- When they press Create my brand book
- Then the page says the brand AI is busy just now, to try again in a minute, with 0 of 20 sections made and the cover
  marked as not come out, and the cover's job keeps rate_limited, never the model's words
- And once the brand AI answers again, Try again makes the cover and the rest of the book
- Test: apps/web/e2e/brand-book.spec.ts

## S543-10 · error

- Given a person with 5 brand AI requests left today
- When they open their brand book and press Create my brand book
- Then the page said that the rest is made tomorrow, and after 5 sections it says to come back tomorrow, keeping them
- And the next day the page goes on by itself and makes the other fifteen
- Test: apps/web/e2e/brand-book.spec.ts

## S543-11 · error

- Given a person whose data makes the brand AI answer something that isn't JSON
- When they press Create my brand book
- Then the page says the answer didn't come out right this time, to try again, without a word of JSON or the model
- And the cover's job keeps invalid_output, nothing is kept for it, and the request was tried once more, no more
- Test: apps/web/e2e/brand-book.spec.ts

## S543-12 · security

- Given a visitor who isn't signed in
- When they open the brand book, its editor, its versions and its print view
- Then each sends them to sign in
- And to come back to that page
- Test: apps/web/e2e/brand-book.spec.ts

## S543-13 · security

- Given a person whose book is made, with the brand book switched off
- When they open their book, its editor, its versions, one version and its print view
- Then each answers 404
- And shows the site's not-found page
- Test: apps/web/e2e/brand-book.spec.ts

## S543-14 · security

- Given two people, each with a made book, the first with an edited story of their own
- When the second opens the address of the first one's edited version
- Then they see the site's not-found page
- And their own book never shows the first one's story
- Test: apps/web/e2e/brand-book.spec.ts

## S543-15 · empty

- Given a person who finished their tests but not their interview
- When they open the brand book, its editor, its versions or its print view
- Then the brand book's address shows its outline (#760), whose one way on leads to their interview, with no contents
  to read and no *Create my brand book*
- And the editor, the versions and the print view each send them to their interview
- Test: apps/web/e2e/brand-book.spec.ts

## S543-16 · empty

- Given a person whose analyses are ready, with no book yet
- When they open their brand book, then its editor, its versions and its print view
- Then the book's page offers Create my brand book, with no contents yet
- And each of the others leads back to the book's page
- Test: apps/web/e2e/brand-book.spec.ts

## S543-17 · cancel

- Given a person who changed their book's title in the editor without saving
- When they press Cancel, then Stay and keep editing; then close the tab; then follow the site's logo and press Leave
  without saving
- Then the dialog says the changes are lost if they leave, and staying keeps the title as typed; the browser asks before
  the tab closes, and the tab stays
- And leaving goes to the logo's page, with nothing saved: one version, and the old title
- Test: apps/web/e2e/brand-book.spec.ts

## S543-18 · cancel

- Given a person who edited their made book
- When they open the version shown now, then the earlier one, press Restore this version and then Cancel
- Then the version shown now has no Restore this version, and says it is the one shown
- And Cancel closes the dialog, the versions stay two, and the book still shows the edit
- Test: apps/web/e2e/brand-book.spec.ts

## S543-19 · a11y

- Given a person whose book is made
- When they open their book and their versions, and press Enter on Voice and tone in the contents
- Then neither page has a serious accessibility violation
- And the contents' link takes them to Voice and tone, on screen
- Test: apps/web/e2e/brand-book.spec.ts

## S543-20 · a11y

- Given a person whose book is made
- When they open the editor, move their story's heading down with the keyboard, type a new heading and press Enter on
  Save changes
- Then the editor has no serious accessibility violation, and every field and button is named
- And the moved and changed heading is saved
- Test: apps/web/e2e/brand-book.spec.ts

## S543-21 · browser

- Given a person whose book is made, on a 390 px phone
- When they open their book, tap Bios and headline in the contents, then open the editor and the print view
- Then each fits the screen with no sideways scrolling
- And the contents' link takes them to that section
- Test: apps/web/e2e/brand-book.spec.ts

## S543-22 · persistence

- Given a person whose book is being made, three or more sections in
- When they reload the page
- Then it goes on where it stopped, and the book opens to read once all twenty are made
- And every section was asked of the brand AI once, and made in one attempt
- Test: apps/web/e2e/brand-book.spec.ts
