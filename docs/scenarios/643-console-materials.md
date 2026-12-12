---
task: 643
title: 'Console: Sky material page in the sidebar'
crud: none (view-only: the page shows Xomoni's own design decisions and takes nothing)
---

# Sky material in the console

The super-admin console has a page for Xomoni's design system and design material, _Sky material_ in its sidebar right after _Brand book_, at `/product/sky-material` (#643). It was first named _Materials_, at `/product/materials`; that address is gone, the site's 404. It documents the design system in one place while it is designed, and grows as each decision is made:

- **Status:** the design system is being designed; each element is drawn on the design canvas, approved, then built. A link opens the design canvas in a new tab, with links to its pages: How it works sketches, Services dropdown, Design system directions and Sky material library.
- **Rules decided:** seven rules, each with the day it was decided (2026-12-11): the direction chosen, Time of day; the painting stays and only the material changes; not the AI default look, with the fourteen banned defaults; free, public fonts; light by default, with its issue, pull request and ADR; each element designed for Xomoni; and the colours from the logo, with a link to the brand book.
- **Sky material (the design system):** its foundations in code since #645. Its grounds, text, four hours (each a wash with its deep tone), night, sun and danger with their values and roles; its type (Gloock, Onest and Vazirmatn); and its corners, depth, focus and icons.
- **The material today:** the five colours the home page is painted with (seven before #687), each with its values and role, marked as today's and to be replaced, and its three fonts, Sky material's own since #645, drawn in themselves: Gloock and Onest replaced Fraunces, Inter and Geist, each on the banned list.
- **Approved components:** the Services menu, built, and How it works, a chosen sketch whose phone version awaits approval.
- **To decide:** the framework path and the design system's name, each marked _Open_.

The page is view-only: its content is plain data in `apps/web/src/modules/admin/domain/materials.ts`. Only a super-admin sees it, as every console page. No test reaches the design canvas's site: each answers it with a page of its own, or refuses it.

The tests run against the local stack, with a super-admin made as the maintainer makes one (ADR-0048).

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-643
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S643-01 · happy

- Given a super-admin in the console
- When they choose Sky material in the sidebar, the entry right after Brand book
- Then the page opens at /product/sky-material, Sky material is marked in the sidebar, and the page links its six sections:
  Status, Rules decided, Sky material (the design system), The material today, Approved components and To decide
- And each link brings its section's heading to the top
- Test: apps/web/e2e/console-materials.spec.ts

## S643-02 · happy

- Given the Sky material page
- When the super-admin reads Status
- Then it says the design system is being designed, each element drawn on the design canvas, approved, then built
- And Open the design canvas links the canvas in a new tab, with links to its four pages by their anchors
- Test: apps/web/e2e/console-materials.spec.ts

## S643-03 · happy

- Given the Sky material page at Rules decided
- When the super-admin reads the rules
- Then seven rules show, each decided on 2026-12-11, the direction chosen, Time of day, first, with the fourteen banned
  defaults of the AI look, the logo's five colours by name and value, and the theme rule's link to ADR-0065
- Test: apps/web/e2e/console-materials.spec.ts

## S643-04 · happy

- Given the Sky material page at The material today
- When the fonts have loaded
- Then five colours show (seven before #687's header left the smoked glass and the gold), each with its values and a swatch, the call to action with its hover colour, the sky as a
  gradient, all marked Today, to be replaced by the design system
- And Gloock, Onest and Vazirmatn are each drawn in themselves, from fonts xomoni.com serves, each marked Sky material,
  Gloock at 32 px, with Fraunces, Inter and Geist named as the banned fonts they replaced (#645)
- Test: apps/web/e2e/console-materials.spec.ts

## S643-05 · happy

- Given the Sky material page at Approved components
- When the super-admin reads them
- Then the Services menu is Approved and built: a panel 260 px wide, each row only an icon and a name, with its pull
  request
- And How it works is Sketch chosen, sketch D, Trail, its phone version awaiting approval, linked to its canvas page
- Test: apps/web/e2e/console-materials.spec.ts

## S643-06 · invalid

- Given a super-admin signed in
- When they open an address under Sky material that doesn't exist, /product/sky-material/rules
- Then they get the site's 404, with a real 404 status, and no Sky material page
- Test: apps/web/e2e/console-materials.spec.ts

## S643-07 · invalid

- Given a link to Sky material with an anchor the page doesn't have, #nowhere, or a query and an anchor holding markup
- When a super-admin opens it
- Then the page opens as it is, at the top for the unknown anchor, and nothing of the query or the anchor is shown
  or run
- Test: apps/web/e2e/console-materials.spec.ts

## S643-08 · invalid

- Given a super-admin signed in
- When they open /product/Sky-Material, /product/SKY-MATERIAL, /product/skymaterial or the page's first address,
  /product/materials
- Then each is the site's 404, with a real 404 status: only the exact address is the page
- Test: apps/web/e2e/console-materials.spec.ts

## S643-09 · error

- Given the design canvas's site can't be reached
- When a super-admin opens Sky material and then Open the design canvas
- Then the page loads whole without asking that site for anything, and the canvas opens in a tab of its own
- And once that tab is closed, the console is still on Sky material, as it was
- Test: apps/web/e2e/console-materials.spec.ts

## S643-10 · error

- Given the font files fail to load
- When a super-admin opens Sky material
- Then each font of today still shows its name, its use and Sky material, in a fallback font
- And every colour's values and both open questions still show
- Test: apps/web/e2e/console-materials.spec.ts

## S643-11 · error

- Given the Sky material page has loaded
- When the network drops
- Then the page stays whole, and its contents still bring To decide and Status into view
- Test: apps/web/e2e/console-materials.spec.ts

## S643-12 · security

- Given an ordinary signed-in account, not a super-admin
- When they open /product/sky-material, with or without a query
- Then they get the site's 404 with a real 404 status, with no console, and no word of Sky material or the design canvas
- Test: apps/web/e2e/console-materials.spec.ts

## S643-13 · security

- Given a signed-out visitor
- When they open /product/sky-material
- Then they are sent to the console's sign-in, with the page as where to go next, and nothing of the page is sent
- And once a super-admin signs in there, Sky material opens
- Test: apps/web/e2e/console-materials.spec.ts

## S643-14 · security

- Given the Sky material page
- When it loads, and the super-admin opens Services dropdown on the canvas
- Then the page asks nothing of any site but xomoni.com and its database
- And every link that leaves the console opens in a new tab with noopener noreferrer: the canvas gets no way back to
  the console and no referrer
- Test: apps/web/e2e/console-materials.spec.ts

## S643-15 · empty

- Given a super-admin's first look at Sky material
- When the page opens
- Then it opens at the top, with no section chosen, no alert or status said, and nothing to fill in or press
- Test: apps/web/e2e/console-materials.spec.ts

## S643-16 · empty

- Given the design system's open questions, none decided yet
- When the super-admin reads To decide
- Then two questions are named, each marked Open: the framework path, which names React Aria Components, and the
  design system's name
- And the direction, the radius strategy and the icon set, decided on 2026-12-11, are no longer listed
- Test: apps/web/e2e/console-materials.spec.ts

## S643-17 · cancel

- Given the Sky material page
- When the super-admin follows The logo in the brand book, then presses the browser's Back
- Then Sky material is back, marked in the sidebar
- And Forward goes to the brand book again
- Test: apps/web/e2e/console-materials.spec.ts

## S643-18 · cancel

- Given Sky material on a phone
- When the super-admin opens the console's menu, where Sky material is marked, and presses Escape
- Then the menu closes and the page stays Sky material
- Test: apps/web/e2e/console-materials.spec.ts

## S643-19 · a11y

- Given the Sky material page
- When the super-admin uses only the keyboard: Tab to Rules decided in the contents, Enter, then Enter on Open the
  design canvas
- Then the address ends in #rules with its heading in view, and the canvas opens in a new tab
- Test: apps/web/e2e/console-materials.spec.ts

## S643-20 · a11y

- Given the Sky material page, in the light theme and the dark theme
- When an accessibility checker runs
- Then it finds no serious violation
- And every link that opens a new tab says so in its name, and every swatch is hidden from screen readers beside the
  words that give its values
- Test: apps/web/e2e/console-materials.spec.ts

## S643-21 · browser

- Given a super-admin on a phone, 390 pixels wide
- When they open Sky material from the console's menu
- Then the menu closes, the cards stack in one column, and nothing scrolls sideways, down to To decide
- Test: apps/web/e2e/console-materials.spec.ts

## S643-22 · persistence

- Given Sky material opened at Approved components
- When the super-admin reloads it, then opens the same address in a second tab
- Then each shows the page with Approved components brought to the top
- Test: apps/web/e2e/console-materials.spec.ts

## S643-23 · happy

- Given the Sky material page at its section Sky material (the design system)
- When the super-admin reads it
- Then it is marked Foundations in code and links the Sky material library on the canvas
- And it shows the two grounds and the four hours, Morning with its wash #CFE2FB, its deep tone #1D3F78 drawn on it,
  and its role; night #161B3D and sun #FDB022; Gloock, Onest and Vazirmatn; and the corners, depth, focus and icons,
  with no pills and the coach as a compass
- Test: apps/web/e2e/console-materials.spec.ts
