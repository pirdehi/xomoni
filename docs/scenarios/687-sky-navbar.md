---
task: 687
title: 'The header and footer in Sky material'
crud: none (the header only shows the session and links: nothing is saved)
---

# The header and footer in Sky material

The site's header, redrawn in Sky material (ADR-0064) and approved by the founder on 2026-12-12 on a full-page preview of the home page. On a computer: the logotype, then _How it works_, _Services_ (a menu of the four services in the journey's order: _Discovery_, _Brand book_, _Footprint_, _Planning_, each with its hour's disc), _Pricing_ and _Resources_; then _Sign in_ and _Create your account_ for a visitor, or _Dashboard_ and the account menu for a signed-in person. The section a page is under carries the sun dot (`aria-current="page"`). Below 960 px the main menu folds into a drawer. _GitHub_, _Install_ and _Privacy_ left the header for the footer, whose four columns are _Services_, _Xomoni_, _Trust_ and _More_.

Over the home page's painting the header has no bar at the top and becomes the paper bar from the first scroll: the hero's scenarios prove that look (docs/scenarios/571-home-hero.md, S571-04, -05, -26 and -27). The phone's drawer and the footer on a phone have their scenarios in docs/scenarios/242-phone-menu.md. Run these with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-687
```

## S687-01 · happy

- Given a visitor on a computer, on /pricing
- When they look at the header
- Then it is the paper bar with How it works, Services, Pricing and Resources, Pricing marked as the page they are on
- And Sign in and Create your account, which leads to sign-up, close it on the right
- And there is no GitHub, Install or Privacy in it, and no Menu button
- Test: apps/web/e2e/site-header.spec.ts

## S687-02 · happy

- Given a visitor on a computer, on /pricing
- When they open Services and choose Discovery
- Then the menu showed Discovery, Brand book, Footprint and Planning, in that order, each to its page, the first in
  focus
- And Discovery's page opens, the menu closed, Services marked as the section, and Discovery marked in the menu
- Test: apps/web/e2e/site-header.spec.ts

## S687-03 · happy

- Given a signed-in person on a computer, on /resources
- When they look at the header
- Then Dashboard and their account menu stand where Sign in and Create your account were, and neither of those is there
- And the main menu is still there, Resources marked
- Test: apps/web/e2e/site-header.spec.ts

## S687-04 · invalid

- Given a visitor on /resources, which has no How it works section
- When they choose How it works
- Then the home page opens at /#how with the section in view
- Test: apps/web/e2e/site-header.spec.ts

## S687-05 · invalid

- Given a visitor who came from /resources to /pricing
- When they choose Pricing again, the page they are on
- Then they stay on the pricing page, Pricing still marked, and Back leads to /resources
- Test: apps/web/e2e/site-header.spec.ts

## S687-06 · invalid

- Given a visitor whose focus is on Services
- When they press Up, then Down past the last service, then End and Home
- Then the menu opens at Planning, Down goes round to Discovery, End to Planning and Home to Discovery
- Test: apps/web/e2e/site-header.spec.ts

## S687-07 · error

- Given a signed-in person, with Supabase out of reach
- When they open the home page and choose Footprint in Services
- Then their account menu is still there, and Footprint's page opens
- Test: apps/web/e2e/site-header.spec.ts

## S687-08 · error

- Given a browser holding a session cookie that can't be read
- When it opens /pricing
- Then the header is a visitor's: Sign in and Create your account, and no account menu
- Test: apps/web/e2e/site-header.spec.ts

## S687-09 · error

- Given a visitor whose browser can't load the site's fonts
- When they open /resources
- Then the main menu's links still sit in the bar, nothing is wider than the screen, and Pricing still leads to its page
- Test: apps/web/e2e/site-header.spec.ts

## S687-10 · security

- Given a signed-in person
- When they open the home page, /pricing and Discovery's page, and the phone's drawer
- Then the header never offers Sign in or an account to make; the drawer offers Dashboard and Sign out
- Test: apps/web/e2e/site-header.spec.ts

## S687-11 · security

- Given a visitor on the home page, with Services open
- When the header's links are read
- Then each is a path on xomoni.com, none to another site, and none opens a new tab
- Test: apps/web/e2e/site-header.spec.ts

## S687-12 · security

- Given a signed-in person, with Services open, then the account menu
- When the header's links are read
- Then none carries their email address, a token, a code or a session
- Test: apps/web/e2e/site-header.spec.ts

## S687-13 · empty

- Given a first visit, with nothing stored
- When the visitor opens and closes Services, then the phone's drawer
- Then no cookie, local storage or session storage was added
- Test: apps/web/e2e/site-header.spec.ts

## S687-14 · empty

- Given a new account, just signed in
- When its first page opens
- Then the header has only the account corner: no How it works, Services, Pricing or Resources
- Test: apps/web/e2e/site-header.spec.ts

## S687-15 · cancel

- Given Services open on /pricing, a service in focus
- When the visitor presses Escape
- Then the menu closes, nothing is followed, and the focus is back on Services
- Test: apps/web/e2e/site-header.spec.ts

## S687-16 · cancel

- Given Services open on /pricing
- When the visitor clicks outside it, then opens it and presses Services again
- Then each time it closes and nothing is followed
- Test: apps/web/e2e/site-header.spec.ts

## S687-17 · a11y

- Given a visitor with a keyboard alone, on /resources
- When they Tab to Services, press Down and then Enter
- Then the menu opens at Discovery, with no serious accessibility violation, and Discovery's page opens
- Test: apps/web/e2e/site-header.spec.ts

## S687-18 · a11y

- Given a visitor on a phone, on the home page
- When they open the Menu and move with Tab and Shift+Tab, then press Escape
- Then the drawer opens with Close menu in focus, the focus goes round inside it, there is no serious accessibility
  violation, and Escape closes it with the focus back on Menu
- Test: apps/web/e2e/site-header.spec.ts

## S687-19 · browser

- Given a visitor on a phone, 390 × 844, on the home page
- When they open the Menu, choose Discovery, open the Menu again, and the screen then turns 1024 wide
- Then the header showed no main menu and nothing was wider than the screen; the drawer listed the four services, then
  How it works, Pricing and Resources, and no GitHub, Install or Privacy
- And Discovery's page opened with the drawer closed, Discovery marked in it, and the wider screen closes the drawer and
  shows the main menu
- Test: apps/web/e2e/site-header.spec.ts

## S687-20 · persistence

- Given the drawer open on /resources, on a phone
- When the page is reloaded
- Then it opens again with the drawer closed and the page free to scroll, and Resources still marked in the drawer
- Test: apps/web/e2e/site-header.spec.ts
