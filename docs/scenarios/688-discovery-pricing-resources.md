---
task: 688
title: 'Discovery service page, a default Pricing page and a Resources landing page'
crud: read
---

# Discovery, Pricing and Resources

Three pages the founder approved on 2026-12-12 with the new header (#687):

- **Discovery** (`/services/discovery`): the five tests of Phase 23 as a service, first in the services' journey (Discovery, Brand book, Footprint, Planning), on the services' template. Each part says where it stands: open only while the brand book and the five tests are both on (`BRAND_BOOK=on`, `BRAND_TESTS_V2=on`), *Opening soon* otherwise, and the advanced level *Coming next* until its paid level is set up (#620).
- **Pricing** (`/pricing`): public, whatever `BILLING_PAGES` says, in Sky material: Free $0, Plus $9 and Pro $19 a month, what each includes (placeholders until the founder decides them, in one module, `modules/billing/domain/pricing.ts`), what stays free on every plan, and Polar. While sales are closed, Plus and Pro say *Coming soon* and start nothing; once they are open, the page does what #422's did. The only data it shows a person is their own plan, read with their own session: `crud: read`.
- **Resources** (`/resources`): the blog, the podcast and videos, each *Coming soon*, with an honest empty state per channel and nothing invented.

The end-to-end build has the brand book and the five tests on, and shows the pages for paid plans. The other states (Discovery with either switch off, /pricing without `BILLING_PAGES`) are proven by the unit tests (`modules/landing/ui/services-page.test.tsx`, `modules/billing/ui/pricing-page.test.tsx`). Run the scenarios with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-688
```

## S688-01 · happy

- Given a visitor on /services
- When they choose Discovery, the first service of the journey
- Then Discovery's page opens, marked Available now, with the five tests (Personality, Values and why, Strengths and
  career, Archetype and shadow, Brand perception) under What you get
- And its Basic level is Available now and its Advanced level Coming next, its way in leads to sign-up, and no price
  shows on the page
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-02 · happy

- Given a visitor, before sales open
- When they open /pricing
- Then Free $0, Plus $9 a month and Pro $19 a month show with what each includes, what is always free on every plan
  and the line about Polar
- And Plus has its 2 px night edge, and Free's Create your account leads to sign-up
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-03 · happy

- Given a visitor on /resources
- When they read the channels and choose Podcast
- Then the Blog, Podcast and Videos cards each say Coming soon
- And the page moves to the Podcast section, which says its first episodes are being recorded
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-04 · invalid

- Given a visitor
- When they open /services/discovery/extra, /services/Discovery or /services/discovery-tests
- Then each answers the site's 404, with a 404 status
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-05 · invalid

- Given a visitor
- When they open /resources/blog, /resources/podcast/1 or /pricing/plus
- Then each answers the site's 404, with a 404 status
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-06 · invalid

- Given a visitor on /pricing, before sales open
- When they turn Plus's Coming soon button into a submit button in the page and click it
- Then the page stays on /pricing with no Buy button
- And there is no form and no plan field behind it, so nothing names a plan to the server
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-07 · error

- Given a visitor whose browser can't load the page's scripts
- When they open /pricing
- Then the plans, their prices and Coming soon still show, with the line that paid plans aren't on sale yet
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-08 · error

- Given a visitor whose browser can't load the site's fonts
- When they open /pricing and /resources
- Then each falls back to the system's fonts and nothing is wider than the window
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-09 · error

- Given a visitor on Discovery's page
- When the network goes away and they open Is it a psychological test?
- Then the answer, a self-reflection and not a psychological assessment or a diagnosis, still shows
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-10 · security

- Given a signed-out visitor on /pricing, before sales open, with the fake Polar listening
- When they click Plus's and Pro's Coming soon buttons
- Then the page stays on /pricing and no checkout opens
- And Polar is asked nothing
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-11 · security

- Given a signed-out visitor on /pricing, once sales are open
- When they look at Plus
- Then its button is Sign in to buy Plus, to /login and back to /pricing, with no Buy button anywhere
- And Polar opens no checkout
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-12 · security

- Given a visitor
- When they open Discovery, /pricing and /resources
- Then nothing is stored in the browser and no cookie is set
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-13 · security

- Given a visitor
- When they open the three pages
- Then every request goes to xomoni.com itself, fonts included, and none to another site
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-14 · empty

- Given Resources, before anything is published
- When a visitor reads each channel's section
- Then each says its first pieces are on their way, and where they will be
- And no list and no link is in them: the page's only links are its three cards' anchors
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-15 · empty · read

- Given a new account on Free, before sales open
- When they open /pricing
- Then Free is marked Your plan, and Go to your dashboard leads to the dashboard
- And Plus and Pro say Coming soon, with nothing to buy
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-16 · cancel

- Given a visitor on /pricing, once sales are open
- When they press Sign in to buy Plus and close the sign-in window with Escape
- Then the window closes and the plans are as they were, at /pricing
- And Polar opens no checkout
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-17 · cancel

- Given a visitor who came to /resources from /pricing
- When they follow the Videos card and go back, then back again
- Then the address is /resources again, with its page, and the next Back leads to /pricing
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-18 · a11y

- Given a visitor on /pricing, before sales open, using the keyboard alone
- When they Tab from Free's button
- Then Plus: coming soon and Pro: coming soon take the focus in turn, by those names
- And Enter and Space on them do nothing, and no button carries the half sun of a main action
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-19 · a11y

- Given a visitor
- When axe checks Discovery, /pricing and /resources in light and in dark
- Then it finds no serious or critical violation
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-20 · browser

- Given a visitor on a phone, 390 px wide
- When they open the three pages
- Then nothing is wider than the screen
- And the plans and the channels stand one under another
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-21 · persistence · read

- Given a signed-in person on Free
- When they open /pricing, reload it and open it in a second tab
- Then Free is marked Your plan each time, and Plus never is
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-22 · happy

- Given a signed-in person on Free, once sales are open
- When they open /pricing
- Then the period to choose and 30 days of Plus show, and the one button with the half sun is Buy Plus, monthly
- And it opens Polar's checkout for their account
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-23 · happy · read

- Given a signed-in person who pays for Pro, once sales are open
- When they open /pricing
- Then Pro is marked Your plan, its button is Manage your plan, to /account/billing
- And there is no Buy button
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts

## S688-24 · security · read

- Given another account that pays for Pro
- When a visitor, then a different person on Free, opens /pricing
- Then the visitor sees no plan marked as theirs
- And the person on Free sees only Free marked Your plan, never Pro
- Test: apps/web/e2e/discovery-pricing-resources.spec.ts
