---
task: 645
title: 'Sky material: the foundations in code'
crud: none (a design system: nothing is saved)
---

# Sky material: the foundations in code

On 2026-12-11 the founder approved Sky material, Xomoni's own design system, under his rule that Xomoni must never look like the defaults AI tools pick ([ADR-0064](../adr/0064-sky-material-xomonis-own-design-system.md), [the spec](../design/sky-material.md)). This task puts its foundations into code and moves the whole site at once: Sky's tokens on every page, Fluent's components on Sky's colours, corners, lift and focus ring, and Gloock, Onest and Vazirmatn in place of Geist, Fraunces and Inter. The home page's painting does not change; only its words' fonts do. The extension keeps its look.

Nothing is saved here: a look only shows.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-645
```

## S645-01 · happy

- Given a visitor on the home page
- When the page and its fonts have loaded
- Then the question in the hero is in Gloock and the words below it in Onest
- And the painting is drawn as before: the sky, the door, the stairs and the traveller
- Test: apps/web/e2e/sky-material.spec.ts

## S645-02 · happy

- Given a visitor
- When they open the privacy policy, a page on Fluent
- Then the page stands on mist, its words in ink and in Onest
- Test: apps/web/e2e/sky-material.spec.ts

## S645-03 · happy

- Given a visitor on /install
- When they look at the guide's Next button, the page's main action
- Then it is night with mist words, and its corners are 4 px
- Test: apps/web/e2e/sky-material.spec.ts

## S645-04 · happy

- Given a visitor on the home page, the privacy policy and the sign-in page
- When each page has loaded
- Then each carries Sky material's tokens (night, the panel's 28 px corner, the lift) and its grain and squircle
  helpers
- Test: apps/web/e2e/sky-material.spec.ts

## S645-05 · invalid

- Given the home page, a service's page, the sign-in page and the privacy policy
- When every word drawn in Gloock is measured
- Then none is under 32 px: Gloock is for display words only
- Test: apps/web/e2e/sky-material.spec.ts

## S645-06 · invalid

- Given five of the site's pages, painted and on Fluent
- When every element's fonts and every font the page declared are listed
- Then none is a banned default: Inter, Geist, Roboto, Fraunces, Instrument Serif or Sans, Space Grotesk
- Test: apps/web/e2e/sky-material.spec.ts

## S645-07 · invalid

- Given a page with no Persian on it, where the Persian font hasn't loaded
- When Persian words appear on it
- Then they are drawn in Vazirmatn, which loads only then
- Test: apps/web/e2e/sky-material.spec.ts

## S645-08 · invalid

- Given a service's page, whose title has an accent word
- When the accent word is drawn
- Then it stands upright in Gloock: the browser never fakes an italic Gloock doesn't have
- Test: apps/web/e2e/sky-material.spec.ts

## S645-09 · error

- Given a visitor whose browser can't load the font files
- When they open the home page and the privacy policy
- Then the words show in their fallbacks (Georgia for the question) and the pages keep their colours
- Test: apps/web/e2e/sky-material.spec.ts

## S645-10 · error

- Given a visitor on a network that is slow to send the font files
- When the home page shows and the fonts arrive later
- Then the hero's question keeps its place and its height: nothing below it jumps
- Test: apps/web/e2e/sky-material.spec.ts

## S645-11 · error

- Given Supabase out of reach
- When a visitor opens the sign-in page
- Then its title is still in Gloock and its fields in Onest
- Test: apps/web/e2e/sky-material.spec.ts

## S645-12 · security

- Given a visitor on the home page
- When its fonts load
- Then every font file comes from xomoni.com itself, and none from Google or another font service
- Test: apps/web/e2e/sky-material.spec.ts

## S645-13 · security

- Given the site's font files
- When the browser fetches them
- Then each is marked same-origin, so another site can't use them
- Test: apps/web/e2e/sky-material.spec.ts

## S645-14 · security

- Given a page with Sky's paper grain on a surface
- When the grain is drawn
- Then it comes from inside the page, and the strict Content-Security-Policy blocks nothing
- Test: apps/web/e2e/sky-material.spec.ts

## S645-15 · empty

- Given a visitor with JavaScript off
- When they open the privacy policy
- Then the page already stands on mist in Onest, from the server's HTML alone
- Test: apps/web/e2e/sky-material.spec.ts

## S645-16 · empty

- Given a first visit, with nothing in the browser's cache
- When the home page loads
- Then it preloads Gloock and Onest, and the Persian font isn't loaded at all
- Test: apps/web/e2e/sky-material.spec.ts

## S645-17 · cancel

- Given a visitor who opened the sign-in window over the home page, its title in Gloock
- When they press Escape
- Then the window is gone, and the home page's question is still in Gloock over the same painting
- Test: apps/web/e2e/sky-material.spec.ts

## S645-18 · cancel

- Given a visitor on the sign-in page who went on to Create an account
- When they go back
- Then the sign-in title shows again, in Gloock
- Test: apps/web/e2e/sky-material.spec.ts

## S645-19 · a11y

- Given the privacy policy, the install guide and a service's page
- When axe checks them, colour contrast included
- Then it finds no serious violation
- Test: apps/web/e2e/sky-material.spec.ts

## S645-20 · a11y

- Given a keyboard user on /install
- When they tab to a link and to a button
- Then each shows a focus ring in night
- Test: apps/web/e2e/sky-material.spec.ts

## S645-21 · browser

- Given a visitor on a phone
- When they open the home page
- Then the question is in Gloock at 32 px or more, and the words in Onest
- Test: apps/web/e2e/sky-material.spec.ts

## S645-22 · persistence

- Given a visitor on the privacy policy
- When they reload it and go on to another page
- Then both are in Onest on Sky's mist, as before
- Test: apps/web/e2e/sky-material.spec.ts
