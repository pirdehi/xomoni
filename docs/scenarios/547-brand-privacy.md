---
task: 547
title: 'BB.10 · Privacy, terms and consent for brand data; delete and download it'
---

# Privacy, terms and consent for brand data; downloading and deleting it

The brand book's privacy and control (#547, [ADR-0050](../adr/0050-brand-data-on-xomonis-server.md)): the privacy policy's section at /privacy#brand-book, which the consent at /brand/start links to, the terms' clause on the brand book, and *Your brand data* on /account, shown only to someone with brand data. *Download my brand data* saves all of it as one JSON file through `GET /api/brand/export`, the site's own route, at most 5 times in 10 minutes; *Delete my brand data* deletes all of it after the person types `delete`. Both work with the person's own session, so the database reads and deletes only their rows. In the tests, each person's brand data is made as /brand/start makes it: `brand_start` with the website's consent version, `brand-2026-12-01`, then an interview answer and a coach question.

## S547-01 · happy

- Given a person with brand data on /account
- When they follow *How your brand data is kept* on the *Your brand data* card
- Then /privacy#brand-book opens with *If you use the brand book* in view
- And opening /privacy#brand-book by its address lands there too, where the section names Z.ai
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-02 · happy

- Given a person who started the brand book, with an interview answer and a coach question
- When they press *Download my brand data* on /account
- Then the browser saves `xomoni-brand-data-<today>.json`
- And it holds the export's format and version, their goal, role, stage and consent version, their interview answer
  and their coach question
- And the card says the download has started, with the file's name
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-03 · happy

- Given a person with brand data on /account
- When they press *Delete my brand data*, type `delete` and press *Delete brand data*
- Then the card says their brand data is deleted from Xomoni's server, and offers nothing more
- And the database has no brand profile of theirs
- And after a reload the card isn't there, while the rest of the account page is
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-04 · happy

- Given a visitor on /terms
- When they read *The brand book*
- Then it says they must be 18 or over, that an AI writes what it makes and can be wrong, that it is not a
  psychological, medical or professional assessment, and that what they publish is their own responsibility
- And its link to the Privacy Policy opens /privacy#brand-book at its section
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-05 · invalid

- Given a person with brand data, in the deletion dialog
- When they type `DELETE` in capitals and press Enter
- Then *Delete brand data* stays disabled and the dialog stays open
- And their brand data is still there
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-06 · invalid

- Given a person with brand data, in the deletion dialog
- When they type ` delete ` with spaces, or `delet`, and press Enter
- Then *Delete brand data* stays disabled
- And only `delete` exactly enables it, and Escape leaves their brand data as it was
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-07 · invalid

- Given a signed-in person with brand data
- When their page sends the download's address a POST with another person's id in its body
- Then the site answers 405 with no file
- And nothing changes in their brand data
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-08 · error

- Given a person with brand data on /account
- When they press *Download my brand data* and the server answers 503
- Then the card says *We couldn't prepare your brand data just now. Try again in a moment.*
- And no file is saved, and the button can be pressed again
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-09 · error

- Given a person with brand data on /account
- When they press *Download my brand data* while the network is down
- Then the card says *We couldn't reach Xomoni. Check your connection and try again.*
- And once the network is back, the next press downloads their file
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-10 · error

- Given a person with brand data in the deletion dialog, with `delete` typed
- When they confirm while the network is down
- Then the card says *We couldn't reach Xomoni.*, and to reload to see whether the data is still there
- And their brand data is still there, and the card is back after a reload
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-11 · security

- Given a visitor who isn't signed in
- When they open /account
- Then they are sent to sign in, and back to /account afterwards
- And the download's address answers them 401 with a message, never data
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-12 · security

- Given two people, Ana and Bo, each with brand data
- When Ana downloads hers, and when her page asks the download's address with Bo's id in its query
- Then both answers hold Ana's goal, interview and coach messages
- And neither holds anything of Bo's
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-13 · security

- Given a person signed in, with brand data
- When a request carrying their cookies comes to the download's address from another site's page
- Then the site answers 403 with no file and nothing of theirs
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-14 · security

- Given a person who downloaded their brand data 5 times in the last 10 minutes
- When they press *Download my brand data* a sixth time
- Then the card says they downloaded it 5 times in the last 10 minutes, and to try again in a few minutes
- And the address answers 429 with a `Retry-After`
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-15 · security

- Given a person with brand data on /account, whose session then ends (signed out in another tab)
- When they press *Download my brand data*
- Then the card says their session has ended and to sign in again
- And no file is saved
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-16 · empty

- Given a signed-in person who never used the brand book
- When they open /account
- Then there is no *Your brand data* card, and the rest of the page is there
- And the download's address, asked anyway, answers an empty export: no profile and empty lists
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-17 · empty

- Given a person who has only given their goal and consent, with no test, interview or coach message
- When they download their brand data
- Then the file holds their profile with the consent version, and empty tests, interview, analyses, books and coach
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-18 · cancel

- Given a person in the deletion dialog, with `delete` typed
- When they press *Cancel*
- Then the dialog closes and nothing is deleted
- And opening it again, the field is empty and *Delete brand data* disabled
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-19 · cancel

- Given a person in the deletion dialog, with `delete` typed
- When they press Escape
- Then the dialog closes
- And after a reload the card is still there, with their brand data
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-20 · a11y

- Given a person with brand data on /account, using only the keyboard
- When they press Enter on *Download my brand data*, then Tab to *Delete my brand data* and press Enter
- Then the file downloads, and the dialog opens with the focus in its field
- And typing `delete` and pressing Enter deletes their brand data
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-21 · a11y

- Given a person with brand data, in light mode
- When axe checks /account with the card, after a download, with the deletion dialog open, then /privacy#brand-book and
  /terms
- Then it finds no serious or critical violation
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-22 · a11y

- Given a person with brand data, in dark mode
- When axe checks /account with the card, after a download, with the deletion dialog open, then /privacy#brand-book and
  /terms
- Then it finds no serious or critical violation
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-23 · browser

- Given a person with brand data on a phone, 390 pixels wide
- When they open /account
- Then the card's buttons are shown, the page doesn't scroll sideways, and the download works
- And /privacy#brand-book lands on its section without scrolling sideways
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-24 · persistence

- Given a person who deleted their brand data
- When they sign out and sign in again, then open /account
- Then there is no *Your brand data* card
- And the download's address answers an export with no profile, no interview and no coach message
- Test: apps/web/e2e/brand-privacy.spec.ts

## S547-25 · persistence

- Given a person with brand data on /account, with /account open in a second tab too
- When they reload, then delete their brand data in the first tab
- Then both tabs showed the card
- And after the second tab reloads, it has no card
- Test: apps/web/e2e/brand-privacy.spec.ts
