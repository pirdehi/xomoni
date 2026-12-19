---
task: 630
title: 'My brand menu: Brand Book, Discovery, Analysis, Calendar, Content'
crud: none (a menu, and two pages that say what they will hold; nothing of a person's data is taken, saved or shown)
---

# My brand menu

The founder's structure for the dashboard's menu (2026-12-07): one place for each thing, mobile first (#630). While the
brand book is on, the sidebar opens with **Journey** (home after sign-in), then the _My brand_ group in this order (the
**Brand coach** left the menu for Xomoni's round button, [748](../adr/0072-xomoni-the-brand-agent-in-chats.md)):

1. **Brand Book**: the book, its editor, versions and print view;
2. **Discovery**: the tests with each one's level and progress (the five tests while `BRAND_TESTS_V2` is on, the four
   otherwise), and other people's view (#619), which both tests' pages lead to;
3. **Analysis**: every result, the four tests' and the five's, and the brand book's three analyses;
4. **Calendar**, marked _Coming_;
5. **Content**, marked _Coming_;

then _My Channels_ ([676](676-my-channels.md), in _Tools for X_'s place since) and _Account_. The headings _My brand_
and _My Channels_ are buttons that fold their groups (founder, 2026-12-13): _My brand_ starts open and _My Channels_
closed on every page, and the person's choice lasts for the tab, a new tab starting from those defaults. Calendar and Content each open a short page that says what it will
hold, that it isn't open yet and holds nothing, and what there is today instead: no sample, no made-up data, no date. On
a phone, the bottom bar holds Roadmap, Brand Book, Discovery, Analysis and More, with everything else in More by
the same groups, and a brand page shows My brand's five as tabs. The page's place is marked current everywhere:
`aria-current="page"` on its own page, `"true"` on a page under it (a result under Analysis, the four tests under My
Tests while it leads to the five, other people's view under Discovery). Where each place leads follows the server's switches, so no link answers 404; while
the brand book is off for the person, nothing of it shows.

The menu takes, saves and shows nothing of a person's data, so `crud` is none; the pages it leads to keep their own
scenarios ([565](565-brand-first-website.md), [544](544-my-brand-book.md), [617](617-brand-tests-v2.md) and others).

The tests run against the local stack. People are made through the database's own functions as themselves
(`apps/web/e2e/support/`); `playwright.config.ts` turns the brand book and the five tests (`BRAND_TESTS_V2=on`) on, and
a test turns the brand book off for its own browser with the tests' cookie. With the five tests off, Discovery leads to
the four: the unit tests prove that state (`domain/menu.test.ts`, `ui/brand-menu.test.tsx`).

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-630
```

## S630-01 · happy

- Given a signed-in person on the dashboard, on a computer
- When they look at the sidebar
- Then it opens with Journey, then My brand, open, with Brand Book, Discovery, Analysis, Calendar, Content and Cloud
  in that order, Calendar and Content marked Coming, and no Brand coach (#748)
- And then My Channels, closed, its places out of sight (#676), and Account with Browsers, Settings and Your account
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-02 · happy

- Given a person whose three analyses are made, who agreed to the five tests (#622)
- When they follow each place of the menu in turn: Journey, Brand Book, Discovery and Analysis
- Then each opens its page (the journey, the brand book, the five tests and the analyses), and that place,
  and only it, is marked as the current page
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-03 · happy

- Given a signed-in person
- When they open Calendar from the menu
- Then the page says Calendar, Coming, that it isn't open yet and holds nothing, and lists what it will hold, nothing
  posted without their approval among it
- And Calendar is marked current, and Ask Xomoni, under Until then, opens Xomoni's window over Calendar, which
  stays current (#748)
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-04 · happy

- Given a signed-in person
- When they open Content from the menu, then See your posts on X in My Channels
- Then Content says what it will hold, drafts and published posts, and that it isn't open yet
- And the link opens X's Content in My Channels, a place of its own with its own name; My Channels and X are as the
  person left them, closed, and opened, X shows Content marked current
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-05 · happy

- Given a person with a finished test
- When they open its result from their tests
- Then the result sits under Analysis, where every result is: Analysis is marked as the current place, and My
  Tests isn't
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-24 · happy

- Given a person on Discovery, the five tests, which they agreed to (#622)
- When they follow Invite people to share their view, under Other people's view
- Then other people's view opens under Discovery: Discovery is marked as the current place, not as the page
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-06 · invalid

- Given a signed-in person
- When they open an address under Calendar or Content that names nothing, such as /brand/calendar/next-week
- Then the page isn't found, with a 404
- And Calendar with a date in its address still shows no date and nothing planned
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-07 · invalid

- Given a person who opens the four tests' old address while the five tests are on
- When the page shows
- Then the four tests are there with the way to the five, and Discovery is marked as the current place, not as the page,
  leading to the five tests
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-08 · invalid

- Given a signed-in person, on a computer and on a phone, who opened My Channels and X
- When every link of the sidebar, the phone's bar, More and My brand's tabs is asked for, the report, X's places and
  the channels' pages among them
- Then each answers its page, never a 404
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-09 · error

- Given a person on a brand page whose session then ends
- When they follow Calendar
- Then they are sent to sign in, and once signed in they are back on Calendar
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-10 · error

- Given a browser where the site's scripts fail to load
- When a person on Calendar follows Content in the menu the server sent
- Then Content opens, with its place marked current
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-11 · error

- Given a person on the dashboard whose quick page loads fail on the network
- When they follow Calendar
- Then Calendar still opens, loaded whole, with its place marked current
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-12 · security

- Given a visitor who isn't signed in
- When they open Calendar's or Content's address
- Then they are sent to sign in, seeing nothing of the page, and are back on it after signing in
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-13 · security

- Given a person for whom the brand book is off
- When they open the dashboard, then Calendar's and Content's addresses
- Then the menu shows none of My brand: no Roadmap, Brand coach, Calendar or Content
- And both addresses answer the site's 404
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-14 · security

- Given an account that never started its brand book
- When it opens Calendar and Content
- Then nothing is recorded for it: no brand profile and no brand event
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-15 · empty

- Given an account that never started its brand book
- When it opens the menu's places
- Then every place is there; Calendar and Content open at once, asking for nothing
- And Discovery asks first for their goal and consent, on the start page
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-16 · empty

- Given a signed-in person on Calendar, then Content
- When the page shows
- Then it holds nothing made up: no post, no date, no number but the brand book's 90-day plan, no field and no button
  but the two headings that fold My brand and My Channels in the sidebar, and the ways to what there is today: on
  Calendar, Ask Xomoni is a button that opens Xomoni's window in place (#746)
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-17 · cancel

- Given a person on a 390 px phone who opens More
- When they press Escape
- Then More closes with the focus back on it, and the page and its marked place are unchanged
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-18 · cancel

- Given a person who followed Calendar from the roadmap
- When they go back, then forward
- Then the roadmap is back with Roadmap marked current, and forward Calendar is again
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-19 · a11y

- Given a person on a computer, with the keyboard alone
- When they press Tab from the top of the dashboard
- Then the focus goes through Roadmap, Brand coach, the My brand heading that folds the group, Brand Book, My
  Tests, Analysis, Calendar and Content in that order, each link named by its words (Calendar Coming), and
  Enter on Calendar opens it, marked current
- And Calendar and Content have no serious accessibility violation, in light and dark mode
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-20 · a11y

- Given a person on a 390 px phone, with the keyboard alone
- When they Tab to More, open it with Enter, move to Content with the arrow keys and press Enter
- Then Content opens, marked current in My brand's tabs, the menus named Dashboard, on a phone and My brand
- And the phone's pages have no serious accessibility violation with More open, in light and dark mode
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-21 · browser

- Given a 390 px phone with a touch screen, then a 360 px one
- When a person opens their journey, Calendar and Content
- Then the bottom bar holds Journey, Brand Book, Discovery, Analysis and More; the journey has no tabs (its map
  comes first, #736), and every other page has the tabs, My brand's places with Coming on Calendar and Content
- And the bar, the tabs, More's items and the pages' buttons are at least 44 px tall, and no page scrolls sideways
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-22 · browser

- Given a computer's screen
- When a person moves between brand pages and the dashboard through the sidebar, opening My Channels and X to reach
  Audience
- Then the sidebar shows, and the phone's bar and tabs stay hidden, page after page
- Test: apps/web/e2e/my-brand-menu.spec.ts

## S630-23 · persistence

- Given a person on Content
- When they reload, open the dashboard in a second tab, then sign out and in again
- Then the menu is the same each time, Content still marked current after the reload; the second tab starts from
  the folds' defaults, My brand open and My Channels closed even on the dashboard's Overview; and the sign-in lands
  home on the roadmap with Roadmap marked current
- Test: apps/web/e2e/my-brand-menu.spec.ts
