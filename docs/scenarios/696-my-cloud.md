---
task: 696
title: 'My Cloud in My brand: a coming place for the person''s files'
crud: none (a place in the menu and a page that says what it will hold; nothing of a person's data is taken, saved or shown, and nothing asks Telegram)
---

# My Cloud

The founder's request of 2026-12-13 (#696): a new place under *My brand*, **My Cloud**, last after My Content. Later it
will hold the person's files from their own cloud on Telegram (Saved Messages), each with its name and an icon for its
kind; folders the person makes; a file opened once it is saved to a folder named `memori` on their computer; and files
uploaded from the computer or from Xomoni. How it connects to Telegram waits on its own decision record.

For now it is marked *Coming*, as My Calendar and My Content are ([630](630-my-brand-menu.md)): in the sidebar, the
phone's *More* and the brand pages' tabs, it leads to `/brand/cloud`, a short page that says what it will hold, that it
isn't open yet and holds nothing, and what there is today instead (the brand book and the brand coach). No sample, no
made-up data, no date, and no request to Telegram. Behind the `BRAND_BOOK` switch and a session, like every brand page.

The page takes, saves and shows nothing of a person's data, so `crud` is none.

The tests run against the local stack. People are made through the database's own functions as themselves
(`apps/web/e2e/support/`); `playwright.config.ts` turns the brand book on, and a test turns it off for its own browser
with the tests' cookie.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-696
```

## S696-01 · happy

- Given a signed-in person on the dashboard, on a computer
- When they look at *My brand* in the sidebar
- Then My Cloud is its last place, after My Content, marked Coming, and leads to `/brand/cloud`
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-02 · happy

- Given a signed-in person
- When they choose My Cloud
- Then its page says what it will hold (the files from Telegram's Saved Messages, folders, the memori folder, uploads)
  and that it isn't open yet, and My Cloud, and only it, is marked as the current page
- And it holds nothing: no field, no file, no folder, no table, no date and no number
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-03 · happy

- Given a person on My Cloud
- When they follow *Until then*'s links
- Then *Open My Brand Book* opens the brand book and *Ask your brand coach* the coach, each marked current
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-04 · invalid

- Given a signed-in person
- When they open an address under My Cloud that names nothing (`/brand/cloud/folders`, `/brand/cloud/files/1`)
- Then the site's page *not found* answers, with a 404
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-05 · invalid

- Given a signed-in person
- When they open My Cloud with a folder and a file in the address (`?folder=Invoices&file=report.pdf`)
- Then the page is the same coming page, and shows neither, nor any folder or file
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-06 · invalid

- Given a signed-in person
- When they type the address in other letters (`/brand/Cloud`, `/brand/CLOUD`)
- Then the site's page *not found* answers, with a 404
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-07 · error

- Given a signed-in person whose session ends while the dashboard is open
- When they choose My Cloud
- Then they are asked to sign in, and after signing in they land on My Cloud
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-08 · error

- Given a person whose browser fails to load the site's scripts
- When they choose My Cloud in the menu the server sent
- Then My Cloud opens all the same, marked current
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-09 · error

- Given a person whose quick page loads fail on the network
- When they choose My Cloud
- Then My Cloud opens, loaded whole, marked current
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-10 · security

- Given a visitor who isn't signed in
- When they open `/brand/cloud`
- Then they are sent to sign in first, see nothing of My Cloud, and land on it after signing in
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-11 · security

- Given a person for whom the brand book is off
- When they look at the menu and open `/brand/cloud`
- Then My Cloud isn't in the menu, and its page answers *not found*, with a 404
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-12 · security

- Given a signed-in person
- When they open My Cloud
- Then the page asks nothing of Telegram, nor of any site but Xomoni's own and its Supabase
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-13 · empty

- Given an account that never started its brand
- When it opens My Cloud
- Then it sees the same coming page, with nothing in it
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-14 · empty

- Given a person on My Cloud
- When they look for a way to upload, make a folder or download
- Then there is none while it is coming: the page's only buttons are the menu's folds
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-15 · cancel

- Given a person who opened My Cloud from the roadmap
- When they go back, then forward
- Then the roadmap, then My Cloud, is shown and marked current each time
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-16 · cancel

- Given a person on a phone with *More* open, My Cloud in it
- When they press Escape
- Then *More* closes, the focus back on it, and they are still on the roadmap: My Cloud didn't open
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-17 · a11y

- Given a person using the keyboard alone, on a computer
- When they press Tab to My Cloud and Enter
- Then My Cloud opens with one main heading, and has no serious accessibility violation, light or dark
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-18 · a11y

- Given a person on a phone
- When they open *More*
- Then it names My Cloud as Coming, opens it, marks it current there and in the tabs, with no serious violation
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-19 · browser

- Given a phone 360 or 390 px wide
- When the person opens My Cloud
- Then it fits with nothing scrolling sideways, its tab is shown, and its links are at least 44 px tall
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-20 · persistence

- Given a person on My Cloud
- When they reload, open it in a second tab, and sign out and in again
- Then My Cloud is shown each time, marked current
- Test: apps/web/e2e/my-cloud.spec.ts
