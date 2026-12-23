---
task: 765
title: 'The brand pages at the site''s top level: Cloud at /cloud'
crud: none (the pages' addresses only; what each page takes or shows is its own task's, in its own file)
---

# The brand pages at the site's top level

The founder's request of 2026-12-21 (#765): Cloud's address was `/brand/cloud`; it is `/cloud`. Every other brand
page left `/brand` too: Your journey is `/journey`, and each page is `/<page>` (`/book`, `/tests/v2`, `/calendar`,
`/channels/linkedin` and the rest). [ADR-0073](../adr/0073-brand-pages-at-the-sites-top-level.md) records why.

Every old address answers a permanent redirect (308) to its new one, the query kept, so a bookmark, an email or a
link already sent still leads to its page. The redirect runs before the proxy, so the new address is guarded as the
old one was: behind the `BRAND_BOOK` switch (off, the site's 404) and a session (signed out, to sign in and back).
What isn't a page (the brand's data routes under `/api/brand`, the brand kit's pictures under `/brand-kit`) stays
where it is.

The tests run against the local stack. People are made through the database's own functions as themselves
(`apps/web/e2e/support/`); `playwright.config.ts` turns the brand book on, and a test turns it off for its own
browser with the tests' cookie.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-765
```

## S765-01 · happy

- Given a signed-in person
- When they open `/cloud`
- Then Cloud's page answers there, with its title
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-02 · happy

- Given a signed-in person with a bookmark to `/brand/cloud`
- When they open it
- Then the server answers a permanent redirect (308) to `/cloud`
- And Cloud's page shows at `/cloud`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-03 · happy

- Given a signed-in person with a link to `/brand`
- When they open it
- Then it redirects permanently to `/journey`, where Your journey shows
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-04 · happy

- Given a signed-in person on the dashboard
- When they look at the page's links
- Then the sidebar's Cloud leads to `/cloud` and Journey to `/journey`, and no link leads under `/brand`
- And choosing Journey opens Your journey
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-05 · happy

- Given a signed-in person
- When they ask for each old address: `/brand`, Cloud, the start, the four and the five tests, the sample's results,
  the interview, the analyses, the book with its editor, versions and print view, the raters, the coach, Calendar,
  Content, LinkedIn and Instagram
- Then each answers a permanent redirect (308) to the same page at the site's top level
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-06 · happy

- Given a signed-in person with an old address carrying a query (`/brand/cloud?folder=a&x=1`) or naming a page deep
  in a place (a test's results, an analysis, a version of the book, one of the five tests' results)
- When the server answers it
- Then the redirect keeps the query and every segment after `/brand`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-07 · happy

- Given a signed-in person
- When they open the old addresses of Calendar, LinkedIn, Instagram and the coach's old page
- Then each page shows at its new address (`/calendar`, `/channels/linkedin`, `/channels/instagram`)
- And the coach's old page leads on, through `/coach`, to Your journey with Xomoni's window open
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-08 · happy

- Given a signed-in person
- When they ask for the brand's data export (`/api/brand/export`) and the brand kit's mark (`/brand-kit/…`)
- Then neither is redirected: each answers where it always has
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-09 · empty

- Given a new person who has done nothing yet
- When they sign in without asking for a page
- Then they land on Your journey at `/journey`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-10 · empty

- Given a signed-in person who never connected Telegram
- When they open Cloud's old address
- Then Cloud's introduction and Connect Telegram show at `/cloud`, and no files
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-11 · invalid

- Given a signed-in person
- When they open Cloud's old address with a slash at its end (`/brand/cloud/`), or with `/brand` in capitals
  (`/BRAND/cloud`)
- Then each still arrives at Cloud at `/cloud`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-12 · invalid

- Given a signed-in person
- When they open an old address that names no page (`/brand/nothing`), or names Cloud in other letters
  (`/brand/Cloud`)
- Then the redirect leads to the same name at the top level (`/nothing`, `/Cloud`), which answers the site's 404
- And no Cloud page shows
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-13 · invalid

- Given a signed-in person
- When they open a look-alike of a brand page (`/clouds`, `/journeys`, `/brandcloud`, `/brands`)
- Then it answers the site's 404 at that address, without any redirect
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-14 · error

- Given a signed-in person, and the site's scripts failing to load
- When they open Calendar's old address
- Then they still arrive at `/calendar`, with the page the server drew
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-15 · error

- Given a signed-in person whose network is down
- When they open Cloud's old address
- Then it fails as any page would
- And once the network is back, the same address arrives at `/cloud`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-16 · error

- Given a person whose session cookie the server can't read
- When they open Cloud's old address
- Then they are sent to sign in, to come back to `/cloud` (`next=/cloud`), and no Cloud page shows
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-17 · security

- Given a visitor who isn't signed in
- When they open `/cloud`
- Then they are sent to sign in first, and Cloud shows nothing
- And after signing in they are back at `/cloud`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-18 · security

- Given a visitor who isn't signed in, with a link to the old `/brand/cloud`
- When they open it
- Then they are sent to sign in for `/cloud`
- And after signing in they are at `/cloud`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-19 · security

- Given a signed-in person, and the brand book off for them
- When they open `/cloud`, `/journey`, `/book` and `/start`
- Then each answers the site's 404 with a 404 status
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-20 · security

- Given a signed-in person, and the brand book off for them
- When they open the old `/brand/cloud`
- Then it leads to `/cloud`, which answers the same 404, and no Cloud page shows
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-21 · security

- Given a visitor who isn't signed in
- When they ask for the old `/brand/cloud`, and then `/cloud`
- Then the first is the same permanent redirect anyone gets, which says nothing about them
- And only `/cloud` sends them to sign in (`/login?next=%2Fcloud`)
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-22 · cancel

- Given a signed-in person on the dashboard who opened Cloud's old address
- When they go Back
- Then they are on the dashboard again, never on `/brand`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-23 · cancel

- Given a signed-in person who opened the old address with Xomoni's window open (`/brand?xomoni=open`)
- When they press Escape
- Then the window closes and they stay on Your journey at `/journey`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-24 · a11y

- Given a signed-in person using only the keyboard
- When they Tab to the sidebar's Cloud and press Enter
- Then Cloud opens at `/cloud`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-25 · a11y

- Given a signed-in person
- When they reach Your journey and Cloud by their old addresses
- Then neither page has a serious accessibility violation
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-26 · browser

- Given a signed-in person on a phone
- When they open Cloud's old address
- Then Cloud shows at `/cloud`, My brand's tabs lead to `/cloud`, and no link leads under `/brand`
- Test: apps/web/e2e/brand-addresses.spec.ts

## S765-27 · persistence

- Given a signed-in person
- When they open Cloud's old address in a second tab, and reload it
- Then the tab shows Cloud at `/cloud`, signed in, before and after the reload
- Test: apps/web/e2e/brand-addresses.spec.ts
