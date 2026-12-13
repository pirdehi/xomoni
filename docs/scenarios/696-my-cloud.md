---
task: 696
title: 'My Cloud in My brand: the place for the person''s files'
crud: none (a place in the menu and its page; the connection the page saves is #698's, in 698-my-cloud-connect.md)
---

# My Cloud

The founder's request of 2026-12-13 (#696): a place under *My brand*, **My Cloud**, last after My Content, for the
person's files from their own cloud on Telegram (Saved Messages). It opened with #698
([ADR-0067](../adr/0067-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md)): its page connects the
person's Telegram from their own browser, behind two locks. That flow is [698](698-my-cloud-connect.md)'s; this file
proves the place itself.

My Cloud is an open place, not marked *Coming*: in the sidebar, the phone's *More* and the brand pages' tabs it leads to
`/brand/cloud`. Every link to it loads the page as a new document, never by a move inside the page, because the page has
a Content-Security-Policy of its own (ADR-0067 §10) that only a full load applies. A person who never connected sees
what My Cloud is and *Connect Telegram*, and no files: they come with #699. Nothing is asked of Telegram until the person
connects. Behind the `BRAND_BOOK` switch and a session, like every brand page.

The tests run against the local stack, with the in-memory Telegram that `XOMONI_E2E_FAKE_TELEGRAM=1` selects. People
are made through the database's own functions as themselves (`apps/web/e2e/support/`); `playwright.config.ts` turns the
brand book on, and a test turns it off for its own browser with the tests' cookie.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-696
```

## S696-01 · happy

- Given a signed-in person on the dashboard, on a computer
- When they look at *My brand* in the sidebar
- Then My Cloud is its last place, after My Content, not marked Coming, and leads to `/brand/cloud` as a full page
  load, the only link of the sidebar that does
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-02 · happy

- Given a signed-in person
- When they choose My Cloud
- Then its page loads as a new document and shows what My Cloud is with *Connect Telegram*, and My Cloud, and only it,
  is marked as the current page
- And it shows no file: no field, no folder, no table and no date
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-03 · happy

- Given a person on another brand page
- When they choose My Cloud, then another place
- Then My Cloud's page arrives with its own policy, which lets it reach Telegram's WebSockets and run WebAssembly, and
  the other place opens as before, marked current
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-04 · invalid

- Given a signed-in person
- When they open an address under My Cloud that names nothing (`/brand/cloud/folders`, `/brand/cloud/files/1`)
- Then the site's page *not found* answers, with a 404
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-05 · invalid

- Given a signed-in person
- When they open My Cloud with a folder and a file in the address (`?folder=Invoices&file=report.pdf`)
- Then the page is the same, and shows neither, nor any folder or file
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
- Then My Cloud opens, loaded whole, marked current, without asking for its contents alone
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

- Given a signed-in person who hasn't chosen *Connect Telegram*
- When they open My Cloud
- Then the page asks nothing of Telegram, opens no WebSocket, and asks nothing of any site but Xomoni's own and its
  Supabase
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-13 · empty

- Given an account that never started its brand
- When it opens My Cloud
- Then it sees the same introduction with *Connect Telegram*, and no files
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-14 · empty

- Given a person on My Cloud who never connected
- When they look for a way to upload, make a folder or download
- Then there is none yet: the page's only buttons are the menu's folds and *Connect Telegram*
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
- Then it names My Cloud, not marked Coming, opens it as a new document, and marks it current there and in the tabs,
  with no serious violation
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-19 · browser

- Given a phone 360 or 390 px wide
- When the person opens My Cloud
- Then it fits with nothing scrolling sideways, its tab is shown, and *Connect Telegram* is at least 44 px tall
- Test: apps/web/e2e/my-cloud.spec.ts

## S696-20 · persistence

- Given a person on My Cloud
- When they reload, open it in a second tab, and sign out and in again
- Then My Cloud is shown each time, marked current
- Test: apps/web/e2e/my-cloud.spec.ts
