---
task: 242
title: xomoni.com on a phone: user scenarios
feature: phone-menu
---

# xomoni.com on a phone

Below 960 px, xomoni.com's header folds its main menu into one _Menu_ (#242), since #687 a paper drawer from the right: the services under their own caption (_Discovery_, _Brand book_, _Footprint_ and _Planning_), then _How it works_, _Pricing_ and _Resources_, then the way in, _Create your account_ and _Sign in_ for a visitor, _Dashboard_ and _Sign out_ for a signed-in person. It opens with the pointer, a tap or the keyboard, holds the focus while open, and closes with _Close menu_, Escape or a tap beside it. Beside the Menu button, a visitor has _Create account_ and a signed-in person their avatar. _GitHub_, _Install_ and _Privacy_ left the header with #687 for the footer, which ends the home page, the install guide, the risks, the privacy policy, the terms, the dashboard and the account page: four columns, _Services_, _Xomoni_ (the main menu's links), _Trust_ (_Privacy_, _Terms_, _Risks_ and _Security_) and _More_ (_Install the extension_, _What's new_, _Algorithm digest_, _Support_ and _GitHub_), then © 2026 Xomoni. The pages of the signed-in app show only the account corner in the header; the dashboard's own bar on a phone has its own scenarios (#245). Written for #345, the features shipped before the scenarios gate.

The tests run xomoni.com in a real browser at a phone's width, 390 × 844, against the local stack. Where a scenario follows a link to github.com, the test answers for GitHub, so nothing leaves the computer. Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-242
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S242-01 · happy

- Given a visitor on the home page, on a phone, where the header shows the logo, Create account and Menu, but no main
  menu
- When they open the Menu and choose Footprint
- Then the drawer closes, the address ends in /services/footprint, and the Footprint service's page opens, its heading
  in view (since #638)
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-02 · happy

- Given a visitor on the home page, on a phone
- When they open the Menu
- Then the drawer lists the services first, Discovery, Brand book, Footprint and Planning (#687)
- And Discovery opens the Discovery service's page, the drawer closed
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-03 · happy

- Given a phone
- When the visitor scrolls to the end of the home page, the install guide, the risks, the privacy policy and the terms
- Then each ends with the footer: four lists named Services, Xomoni, Trust and More, with Discovery, Brand book,
  Footprint, Planning, How it works, Pricing, Resources, Privacy, Terms, Risks, Security, Install the extension, What's
  new, Algorithm digest, Support and GitHub, in that order, with Terms of sale and Refund policy after Terms while the
  pages for paid plans are shown, as in the browser tests (#420); then © 2026 Xomoni and Not affiliated with X Corp. or
  LinkedIn Corporation. (#687)
- And every link fits within the phone's width, and nothing on the page is wider than the screen
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-04 · happy

- Given a visitor on the home page, on a phone
- When they follow the footer's Install the extension, then Risks, Privacy and Terms from each page they land on
- Then each opens its page: the install guide, the risks, the privacy policy and the terms of use
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-05 · happy

- Given a visitor who scrolled the home page down to the footer, on a phone
- When they look up and open the Menu
- Then the header is still at the top of the screen with its Menu, and How it works in the drawer brings that section
  back, just below the header
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-06 · invalid

- Given a visitor on the risks page, which has no How it works section
- When they choose How it works in the drawer
- Then the home page opens at /#how, with the How it works section at the top of the screen, below the header
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-07 · invalid

- Given a visitor on the pricing page, on a phone
- When they open the Menu and choose Pricing, the page they are on
- Then the drawer marks Pricing as the current page, and no other link; choosing it closes the drawer and keeps the
  pricing page
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-08 · invalid

- Given a visitor on the install guide who looks for GitHub, Install or Privacy, which the Menu held before #687
- When they open the Menu, then look at the header and the footer
- Then neither the drawer nor the header has them, and the footer has GitHub, Install the extension and Privacy
- And the footer's Privacy opens the privacy policy
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-09 · invalid

- Given a visitor at the home page's How it works, who scrolled back to the top
- When they choose How it works in the drawer again, the address already ending in /#how
- Then the section comes back to the top of the screen, with no new entry in the tab's history: Back leaves /#how
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-10 · invalid

- Given the drawer open on the home page, on a phone
- When the screen gets shorter but stays a phone's width, then the phone is turned on its side, 844 px wide, then the
  window grows to a tablet's on its side, 1024 px wide
- Then the drawer stays open while the screen is under 960 px, and closes once it is wider: the header has room for How
  it works, Services, Pricing and Resources, and the page scrolls again
- And turned upright again, the Menu is closed until it is opened, and opens with its seven site links
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-11 · error

- Given a browser whose session cookie can't be read, such as one damaged or cut short
- When it opens the home page, on a phone
- Then the header shows Create account, as to a visitor, with no avatar and no error, and the drawer opens with its
  seven site links, Sign in and Create your account, Pricing leading to the pricing page
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-12 · error

- Given a signed-in person whose browser can't reach Supabase
- When they open the home page on a phone
- Then the header still shows their avatar, read from this browser's cookie, and the drawer opens with its seven site
  links and Dashboard, Resources leading to the resources page
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-13 · error

- Given a phone on which the page's JavaScript doesn't run, blocked or failed to load
- When the visitor looks for the install guide, the risks or the terms
- Then the footer lists every page, and its links lead there as plain links: Install the extension, Risks and Terms
  each open their page
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-14 · error

- Given a visitor on the install guide, on a phone, while github.com can't be reached
- When they choose GitHub in the footer, and go Back from the browser's error page
- Then the install guide is back, with the drawer closed, and the Menu opens again with its seven site links
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-15 · error

- Given the logo's image failing to load
- When a visitor on the install guide looks at the header and follows the logo
- Then the logo is still a link named Xomoni, the image being decorative, and it leads to the home page
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-16 · security

- Given a visitor on /install?from=newsletter, on a phone
- When they choose GitHub in the footer (in the Menu before #687)
- Then GitHub opens in the same tab, not a new one, so it has no hold on xomoni.com's page (`window.opener` is null)
- And GitHub is told only the site's origin as the referrer, never the page's path or its query
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-17 · security

- Given a visitor, signed out, on the home page, on a phone
- When they open the Menu and look at the footer
- Then the header offers Create account and no avatar, and every link in the drawer and the footer is one of the
  site's public pages or sections, sign-in or sign-up, or the project on github.com, over https: no Dashboard, Settings
  or Sign out
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-18 · security

- Given a signed-in person on the home page, on a phone, with their avatar beside the Menu
- When they open the Menu and look at the footer
- Then the drawer has the seven site links, then Dashboard and Sign out, never Create your account or Sign in, and the
  footer a visitor's links
- And no link carries the person's email, their account's id or their session
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-19 · empty

- Given a first visit, nothing of xomoni.com in this browser yet
- When the visitor opens the home page on a phone, opens the Menu, and closes it with Escape
- Then Create account stands beside the Menu, the drawer shows its seven site links, and opening and closing it adds no
  cookie and nothing to the browser's storage
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-20 · empty

- Given a new account with nothing yet, signed in
- When the person opens their account page on a phone
- Then the header has no Menu and no main menu, only their avatar, and the page ends with the full footer
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-21 · cancel

- Given the drawer open on the home page, scrolled a little, on a phone
- When the visitor taps the dimmed page beside it
- Then the drawer closes, the focus is back on Menu, nothing is followed, and the page stays where it was
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-22 · cancel

- Given the drawer open, the focus on Close menu, the Menu button saying it is expanded
- When the visitor presses Close menu
- Then the drawer closes, the button says it is collapsed and has the focus, and the page stays the same
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-23 · cancel

- Given the drawer opened with the keyboard, the focus moved by Tab from Close menu to Footprint
- When the visitor presses Escape
- Then the drawer closes without following Footprint, and the focus is back on the Menu button
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-24 · cancel

- Given the home page scrolled part way down, on a phone
- When the visitor opens the Menu, then closes it with Escape
- Then while it is open the page behind it doesn't scroll, and once closed it is where it was and scrolls again
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-25 · a11y

- Given a visitor using the keyboard alone, at the top of the home page on a phone
- When they press Tab until Menu, then Space, then Tab through the drawer and on
- Then Tab reaches Skip to the content, the logo, Create account, then Menu; Space opens the drawer on Close menu; Tab
  goes through Discovery, Brand book, Footprint, Planning, How it works, Pricing, Resources, Create your account and
  Sign in, then back to Close menu, and Shift+Tab from Close menu to Sign in: the focus stays in the drawer
- And Enter on Pricing opens the pricing page
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-26 · a11y

- Given a screen reader on the home page, on a phone
- When it reads the header, opens the Menu, and reads the footer
- Then the header's links are a navigation named Main, the footer's a navigation named Site; the button is named Menu,
  says it opens a dialog, that it is expanded while open, and which dialog it controls; the drawer is a modal dialog
  named Menu, its services a list named Services, its Close button named Close menu, and each link by its words
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-27 · a11y

- Given a phone, in light mode, then in dark mode
- When the drawer is open on the install guide, the risks, the privacy policy and the terms, and then the footer is in
  view
- Then axe finds no serious or critical violation
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-28 · browser

- Given an iPhone, used by touch
- When the visitor taps Menu, then Footprint
- Then the drawer opens, closes as the Footprint service's page opens, and nothing is wider than the screen
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-29 · browser

- Given a window 959 px wide, then 960 px
- When the visitor looks at the header
- Then at 959 px it shows the Menu and hides the main menu; from 960 px it shows How it works, Services, Pricing and
  Resources, each leading where the drawer's would, no Menu, and no GitHub, Install or Privacy
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-30 · persistence

- Given a visitor at the home page's How it works, reached from the drawer, with the drawer open again
- When they reload the page
- Then the address still ends in /#how, the section is in view, the drawer is closed, and it opens again
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-31 · persistence

- Given a visitor who went from the risks page to the pricing page through the drawer
- When they go Back, then Forward
- Then Back shows the risks page with the drawer closed, and Forward the pricing page
- Test: apps/web/e2e/phone-menu.spec.ts

## S242-32 · happy

- Given a visitor on the risks page, on a phone
- When they look at the header's logo, then press it
- Then it shows the logotype (#579): Xomoni's mark, then the letters omoni as a picture from xomoni.com itself, to
  the right of the mark and on its line; it is named Xomoni once for a screen reader
- And pressing it opens the home page
- Test: apps/web/e2e/phone-menu.spec.ts
