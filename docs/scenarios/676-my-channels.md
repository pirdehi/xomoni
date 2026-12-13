---
task: 676
title: 'Sidebar: My Channels (Report, X, LinkedIn, Instagram) replaces Tools for X'
crud: none (a menu, and two pages that say what is coming; nothing of a person's data is taken, saved or shown)
---

# My Channels

The founder's sketch of 2026-12-12 (#676). While the brand book is on, the sidebar's group *Tools for X* becomes **My
Channels**, after *My brand* and before *Account*, which stay as they are. In order:

1. **Report** (*All channels*): one report across every channel. Today it is the dashboard's Reports, at its own
   address (`/dashboard/reports`), headed *Report* with a sentence that says it covers all your channels and that only X
   has data today. It is no longer among X's places.
2. **X**: a disclosure button (`aria-expanded`, `aria-controls`) that shows X's eleven places indented under it:
   Overview, Audience, Content, Engagement, Reach, Library, Comments, Cleanup, Watch, Activity and Account health. A
   click, Enter or Space toggles it and never leaves the page.
3. **LinkedIn**, marked *Soon*: a page (`/brand/channels/linkedin`) that says LinkedIn's tools will live here, what it
   will hold, that it isn't open yet and holds nothing, and what there is today instead.
4. **Instagram**, marked *Soon*: the same, at `/brand/channels/instagram`.

The headings *My brand* and *My Channels* fold their groups too (founder, 2026-12-13): each is a button
(`aria-expanded`, `aria-controls`) that a click, Enter or Space opens or closes in place. On every page, whatever page it
is, even one of X's places such as the dashboard's Overview, *My brand* starts open, and *My Channels* and X inside it
start closed. The person's choice for each fold lasts while the tab does (`sessionStorage`), across pages, reloads and
back and forward; a new tab starts from those defaults again. A closed group that holds the current page shows its
heading in the brand's colour.

On a phone, *More* lists the same groups, My Channels' items always shown: X is an item that shows or hides its places
under it without closing the menu, sharing the sidebar's X fold, closed until the person opens it. Wherever the site said *Tools for X*, it now points to X in My Channels. While the brand book is off for the
person, the menu is the dashboard's four groups, Reports and all, exactly as before.

The menu takes, saves and shows nothing of a person's data, so `crud` is none; the places it leads to keep their own
scenarios ([245](245-website-dashboard.md), [257](257-reports.md), [630](630-my-brand-menu.md) and others).

The tests run against the local stack. People are made through the database's own functions as themselves
(`apps/web/e2e/support/`); `playwright.config.ts` turns the brand book on, and a test turns it off for its own browser
with the tests' cookie. The unit tests prove the group's structure (`domain/channels.test.ts`), the disclosure and the
menus (`ui/dashboard-frame.test.tsx`), and the channels' pages (`modules/brand`'s `ui/coming.test.tsx`).

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-676
```

## S676-01 · happy

- Given a signed-in person on their roadmap, on a computer
- When they look at the sidebar
- Then it holds My brand (open), My Channels (closed) and Account, and no Tools for X; only My brand's and Account's
  links show
- And opened, My Channels lists Report (All channels), X, LinkedIn marked Soon and Instagram marked Soon, in that
  order, with X closed and none of its places shown
- Test: apps/web/e2e/my-channels.spec.ts

## S676-02 · happy

- Given a signed-in person on their roadmap
- When they open My Channels, press X, then press it again
- Then X's eleven places show indented under it, from Overview to Account health, without the report
- And they hide again, and the person is still on the roadmap, marked current
- Test: apps/web/e2e/my-channels.spec.ts

## S676-03 · happy

- Given a signed-in person who opened My Channels and X
- When they follow Audience, then open Activity at its address in the same tab
- Then each page opens with X still open, as the person left it, and its place, and only it, marked as the current
  page
- Test: apps/web/e2e/my-channels.spec.ts

## S676-04 · happy

- Given a signed-in person who opened My Channels
- When they follow Report
- Then /dashboard/reports opens headed Report, saying it is one report across all their channels and that only X has
  data today
- And Report is marked current, with X closed
- Test: apps/web/e2e/my-channels.spec.ts

## S676-05 · happy

- Given a signed-in person who opened My Channels
- When they follow LinkedIn, then Instagram, then See your posts on X in My Channels
- Then each channel's page says its tools will live here, Soon, that it isn't open yet, and what it will hold (LinkedIn
  only through its official export and APIs), marked current in the sidebar
- And the last link opens X's Content with X as the person left it, closed; opened, X shows Content marked current
- Test: apps/web/e2e/my-channels.spec.ts

## S676-06 · invalid

- Given a signed-in person
- When they open an address under the channels that names nothing: /brand/channels, /brand/channels/x,
  /brand/channels/linkedin/posts or /brand/channels/tiktok
- Then the page isn't found, with a 404
- Test: apps/web/e2e/my-channels.spec.ts

## S676-07 · invalid

- Given a signed-in person who guesses an address beside X's places
- When they open /dashboard/linkedin, /dashboard/instagram or /dashboard/report
- Then the not-found page shows, and no channel's or report's page
- Test: apps/web/e2e/my-channels.spec.ts

## S676-08 · invalid

- Given a signed-in person on the dashboard, who opened My Channels and X
- When every link of the sidebar is asked for, the report, X's places and the channels' pages among them
- Then each answers its page, never a 404
- Test: apps/web/e2e/my-channels.spec.ts

## S676-09 · error

- Given a browser where the site's scripts fail to load
- When a person on LinkedIn's page looks at the menu the server sent, then follows My Content in it
- Then the menu shows the folds' defaults, My brand open and My Channels closed, even on a page My Channels holds
- And My Content's page opens, marked current
- Test: apps/web/e2e/my-channels.spec.ts

## S676-10 · error

- Given a person on their roadmap, My Channels open, whose quick page loads fail on the network
- When they follow LinkedIn
- Then LinkedIn's page still opens, loaded whole, marked current
- Test: apps/web/e2e/my-channels.spec.ts

## S676-11 · error

- Given a person on their roadmap, My Channels open, whose session then ends
- When they follow Instagram
- Then they are sent to sign in, and once signed in they are back on Instagram's page
- Test: apps/web/e2e/my-channels.spec.ts

## S676-12 · security

- Given a visitor who isn't signed in
- When they open LinkedIn's or Instagram's page
- Then they are sent to sign in, seeing nothing of the page, and are back on it after signing in
- Test: apps/web/e2e/my-channels.spec.ts

## S676-13 · security

- Given a person for whom the brand book is off
- When they open the dashboard, then the channels' addresses
- Then the menu has no My Channels, no button at all (no fold, no X), no LinkedIn, Instagram or Report, but its four
  groups, and Reports opens headed Reports, as before
- And both channels' addresses answer the site's 404
- Test: apps/web/e2e/my-channels.spec.ts

## S676-14 · security

- Given an account that never started its brand book
- When it opens LinkedIn's and Instagram's pages
- Then nothing is recorded for it: no brand profile and no brand event
- Test: apps/web/e2e/my-channels.spec.ts

## S676-15 · empty

- Given an account that never started its brand book, with no numbers yet
- When it opens My Channels and X, then Report
- Then X's eleven places are there, and Report opens headed Report, saying only X has data today, with its weekly
  report for all accounts
- Test: apps/web/e2e/my-channels.spec.ts

## S676-16 · empty

- Given a signed-in person on LinkedIn's page, then Instagram's
- When the page shows
- Then it holds nothing made up: no post, no date, no number, no field and no button but the two headings that fold
  My brand and My Channels in the sidebar, and the two ways to what there is today
- Test: apps/web/e2e/my-channels.spec.ts

## S676-17 · cancel

- Given a person on Library, one of X's places, who opened My Channels and X
- When they close X, then open it again
- Then X's places hide, and the page stays Library; opened again, Library is still marked current
- Test: apps/web/e2e/my-channels.spec.ts

## S676-18 · cancel

- Given a person who opened My Channels and X on Audience, then followed LinkedIn
- When they go back, then forward
- Then Audience is back with X as they left it, open, and Audience marked current, and forward LinkedIn is marked
  again
- Test: apps/web/e2e/my-channels.spec.ts

## S676-19 · a11y

- Given a person on a computer, on their roadmap, with the keyboard alone
- When they Tab to My Channels' heading and press Enter, Enter and Space, then Tab to Report and X, press Enter, Tab,
  Shift+Tab, Space, then Tab and Enter
- Then Enter opens My Channels, Enter closes it and Space opens it again, the focus staying on its heading and the
  roadmap still the page, marked current
- And X opens and its first place, Overview, takes the focus next; Space closes it, the focus on X; then Tab goes past
  X's hidden places to LinkedIn, and Enter opens LinkedIn's page
- Test: apps/web/e2e/my-channels.spec.ts

## S676-20 · a11y

- Given a signed-in person
- When the roadmap and Audience with My Channels closed, then Audience, Report and LinkedIn's page with My Channels
  and X open, are checked, in light and dark mode
- Then none has a serious accessibility violation
- Test: apps/web/e2e/my-channels.spec.ts

## S676-23 · a11y

- Given a person on a 390 px phone, on Instagram's page, with the keyboard alone
- When they Tab to More, press Enter, move to X with the arrow keys, press Enter, move down to Audience and press Enter
- Then More marks Instagram current, X shows its places without closing the menu, and Audience opens
- And More opened again has X open with Audience marked current, with no serious accessibility violation
- Test: apps/web/e2e/my-channels.spec.ts

## S676-21 · persistence

- Given a person on Watch, one of X's places, who opened My Channels and X
- When they reload, open Report in a second tab, then sign out and in again in the first tab
- Then X is open again after the reload with Watch marked current; the second tab shows Report with the same groups
  and the folds' defaults, My brand open and My Channels closed though it holds the report; and the sign-in in the
  same tab lands on the roadmap with the folds' defaults again, My brand open and My Channels and X closed (#694)
- Test: apps/web/e2e/my-channels.spec.ts

## S676-22 · cancel

- Given a person on a 390 px phone with a touch screen, on their roadmap
- When they open More, tap X, then press Escape
- Then More lists My brand, My Channels and Account, with LinkedIn leading to its page; X shows its places without
  closing More; and Escape closes it with the focus back on More, on the roadmap still
- Test: apps/web/e2e/my-channels.spec.ts

## S676-24 · browser

- Given a 390 px phone with a touch screen, then a 360 px one
- When a person opens More on Audience, then LinkedIn's, Instagram's and Report's pages
- Then X in More is closed until tapped at 390 px, and still open at 360 px, the tab's choice
- And More's items, X's places among them, and the channels' buttons are at least 44 px tall, and no page scrolls
  sideways
- Test: apps/web/e2e/my-channels.spec.ts

## S676-25 · persistence

- Given a person who just signed in, on the dashboard's Overview, one of X's places
- When they look at the sidebar, open My Channels and X, fold My brand, follow Audience, open the roadmap at its
  address, reload it, then open the dashboard in a new tab
- Then at first My brand is open and My Channels and X are closed, even on Overview, no place of My Channels in sight
- And opened, Overview shows marked current under X and the page stays; folded, My brand hides its places
- And the choice holds on Audience, on the roadmap and after the reload: My brand folded, My Channels and X open
- And the new tab starts from the defaults again, while the first tab keeps its choice
- Test: apps/web/e2e/my-channels.spec.ts
