---
task: 638
title: 'Services: a dropdown in the header and a landing page per service'
feature: services
---

# Services

The founder asked on 2026-12-11 for a _Services_ item in the header (#638). On a computer it is one button in place of the _Brand book_, _Content_ and _Footprint_ links, opening a menu of the three services on the painting's cream glass, each only its gold emblem and its name: **Brand book**, **Footprint** and **Planning** (the founder's sketch of 2026-12-11: no line under each name, no status, no _All services_; a new service becomes a new row). On a phone the same three sit under their own heading in the header's _Menu_. Each service has its own page on one template (the hero with where it stands, the problem, what you get, how it works, its levels, your data, questions, the other services and the closing), and `/services` tells the three as one journey: who you are, what you've left behind, and how you show up next. Every page says what works today and what is coming, and names no price.

The end-to-end build has the brand book switched on, so the brand book and Planning say _Available now_; with the switch off they say _Opening soon_, which the unit tests prove (`modules/landing/ui/services-page.test.tsx`). Run the scenarios with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-638
```

## S638-01 · happy

- Given a visitor on the home page, on a computer
- When they open Services in the header and choose Footprint
- Then the menu shows Discovery (since #688), Brand book, Footprint and Planning, each only its emblem and its name,
  and nothing else
- And Footprint's page opens at /services/footprint, with its heading, and the menu closes
- Test: apps/web/e2e/services.spec.ts

## S638-02 · happy

- Given a visitor on /services
- When they read the journey and choose Planning
- Then the four services are listed in order, Discovery (since #688), Brand book, Footprint and Planning, marked
  Available now, Available now, Available on X today and Available now
- And Planning's page opens
- Test: apps/web/e2e/services.spec.ts

## S638-03 · happy

- Given a visitor on the brand book's page
- When they read its levels
- Then Basic is Available now and Advanced is Coming next, with no price anywhere on the page
- And its way in, Get your brand book, leads to sign-up and then the brand book's start
- Test: apps/web/e2e/services.spec.ts

## S638-04 · happy

- Given a visitor on Footprint's page
- When they read what they get and follow Install the extension
- Then the review and the cleanup of their past on X are Available on X today, and the analysis against the brand book
  and their LinkedIn history are Coming next
- And the install guide opens
- Test: apps/web/e2e/services.spec.ts

## S638-05 · happy

- Given a visitor on Planning's page
- When they read what they get and look at the other services
- Then the weekly publishing rhythm and publishing with their approval are the two parts Coming next
- And the other services are Discovery, Brand book and Footprint, never Planning itself
- Test: apps/web/e2e/services.spec.ts

## S638-06 · invalid

- Given a visitor
- When they open /services/unknown, /services/brand-book-2 or /services/brand-book%2e
- Then each answers with the site's not-found page and a 404 status
- And /services/%2e%2e, a dot segment, resolves to the home page as the URL standard says, never to a service's page
- Test: apps/web/e2e/services.spec.ts

## S638-07 · invalid

- Given a link made with a name the services had before the founder renamed them
- When the visitor opens /services/media-strategy, /services/digital-footprint or /services/Brand-Book
- Then each answers 404, and no stale page is shown
- Test: apps/web/e2e/services.spec.ts

## S638-08 · invalid

- Given a visitor
- When they open an address under a service's page, /services/brand-book/extra
- Then it answers 404
- Test: apps/web/e2e/services.spec.ts

## S638-09 · error

- Given a network that fails to deliver the page's scripts
- When the visitor opens Planning's page
- Then its heading, every status and every link to the other services are still there, rendered by the server
- Test: apps/web/e2e/services.spec.ts

## S638-10 · error

- Given the page's fonts failing to load
- When the visitor opens the brand book's page
- Then the page falls back to the system's fonts, its heading shows, and nothing is wider than the window
- Test: apps/web/e2e/services.spec.ts

## S638-11 · error

- Given a visitor on Footprint's page whose network goes down
- When they open a question and close it again
- Then its answer shows and hides, with no request needed
- Test: apps/web/e2e/services.spec.ts

## S638-12 · security

- Given a visitor with no account
- When they open the hub, the Services menu and the brand book's page
- Then nothing is stored in the browser and no cookie is set
- Test: apps/web/e2e/services.spec.ts

## S638-13 · security

- Given a visitor
- When they open the hub and each service's page
- Then every request goes to xomoni.com itself: the fonts are self-hosted, and no other site learns of the visit
- Test: apps/web/e2e/services.spec.ts

## S638-14 · security

- Given a signed-in person
- When they open Planning's page
- Then it is the same page a visitor sees, and no link on it carries their email or account id
- Test: apps/web/e2e/services.spec.ts

## S638-15 · security

- Given the hub and the three pages
- When the browser receives each
- Then each comes with the site's security headers: the Content-Security-Policy forbidding framing, X-Frame-Options and
  nosniff
- Test: apps/web/e2e/services.spec.ts

## S638-16 · empty

- Given someone with no account who opens a shared link to Planning's page
- When they look for a way in
- Then the header offers Sign in, and the closing section offers Get your brand book, leading to sign-up
- Test: apps/web/e2e/services.spec.ts

## S638-17 · empty

- Given someone without the extension, on Footprint's page
- When they look for a way in
- Then the hero and the closing section each offer Install the extension, leading to the install guide
- Test: apps/web/e2e/services.spec.ts

## S638-18 · cancel

- Given the Services menu open on /services
- When the visitor presses Escape
- Then the menu closes, the focus goes back to Services, and the address is unchanged
- Test: apps/web/e2e/services.spec.ts

## S638-19 · cancel

- Given the Services menu open on the home page
- When the visitor clicks outside it
- Then the menu closes, and nothing is followed
- Test: apps/web/e2e/services.spec.ts

## S638-20 · a11y

- Given a visitor using only the keyboard, on the home page
- When they focus Services, press Enter, then the down arrow three times, then Enter
- Then the menu opens on Discovery (first since #688), moves through Brand book to Planning, and Planning's page opens
- Test: apps/web/e2e/services.spec.ts

## S638-21 · a11y

- Given the hub and the three pages, in light and dark
- When axe checks each
- Then it finds no serious or critical violation
- Test: apps/web/e2e/services.spec.ts

## S638-22 · browser

- Given a phone, 390 × 844
- When the visitor opens the hub and each service's page, then the header's Menu
- Then nothing is wider than the screen, and the Menu's drawer (#687) holds Discovery and Planning, each leading to
  its page
- Test: apps/web/e2e/services.spec.ts

## S638-23 · persistence

- Given a visitor on the brand book's page with a question open
- When they reload the page
- Then the same page and address come back, with every question closed
- Test: apps/web/e2e/services.spec.ts
