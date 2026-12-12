---
task: 513
title: 'Social link previews: a share card per page, its own og:url and canonical'
feature: link-previews
---

# Social link previews

A link to xomoni.com shared on LinkedIn, Facebook, X, WhatsApp, Telegram, Slack, Discord, iMessage, Bluesky or Mastodon shows the page it leads to (#513). Each public page names its own address (`og:url` and `<link rel="canonical">`), its own title and description, and a 1200 × 630 share card in Xomoni's brand, with its logotype, the page's headline and its message in the middle square, so a square crop keeps them, and the logo's four colours in the corners. The home page, /install, /risks, /privacy, /terms, the services' hub (/services) and each service's page (/services/brand-book, /services/footprint, /services/planning) have cards of their own; the other public pages share the home page's. The cards are drawn once when the site is built, from the repository's files, so they hold nobody's data, and other sites may load them and the icons. Signed-in pages stay out of search engines and never claim an address.

The apps read the server's HTML without running JavaScript, so most tests fetch it the same way, with each app's user agent. Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-513
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S513-01 · happy

- Given LinkedIn fetching a link to any public page: the home page, /install, /risks, /privacy, /terms, the services'
  hub and its three services, sign-in, sign-up, the password reset, the algorithm digest and a month of it, the plans,
  the terms of sale and the refunds
- When it reads the page's HTML as LinkedInBot/1.0
- Then og:url and the canonical address are that page's own address on https://xomoni.com
- And the page has its own title and description, og:site_name Xomoni, og:type website and og:locale en_US
- And og:image is an absolute https address of a 1200 × 630 PNG, and twitter:card is summary_large_image on the same
  image
- Test: apps/web/e2e/social-previews.spec.ts

## S513-02 · happy

- Given Facebook fetching the same pages as facebookexternalhit/1.1
- When it reads each page's HTML
- Then it finds the same, each page's own
- And no page but the home page carries the home page's description: privacy, terms, sign-in, sign-up and the
  password reset each say what they are about
- Test: apps/web/e2e/social-previews.spec.ts

## S513-03 · happy

- Given the card every public page names
- When an app fetches it
- Then it answers 200 with image/png, 1200 × 630 pixels, under 300 KB, which WhatsApp still shows
- And Cross-Origin-Resource-Policy: cross-origin, with no cookie set
- Test: apps/web/e2e/social-previews.spec.ts

## S513-04 · happy

- Given the home page, /install, /risks, /privacy, /terms, /services, /services/brand-book, /services/footprint and
  /services/planning
- When an app fetches each one's card
- Then each is a card of its own, with its own headline: nine different pictures
- Test: apps/web/e2e/social-previews.spec.ts

## S513-05 · invalid

- Given a link to /install with tracking parameters, utm_source, utm_medium and fbclid
- When LinkedIn fetches it
- Then the page answers, and its canonical address and og:url are https://xomoni.com/install, with no query
- Test: apps/web/e2e/social-previews.spec.ts

## S513-06 · invalid

- Given a link to /privacy/ with a trailing slash
- When LinkedIn fetches it
- Then it is redirected (308) to /privacy, whose own address, title and card it then shows
- Test: apps/web/e2e/social-previews.spec.ts

## S513-07 · invalid

- Given an old share whose card address carries another version in its query
- When the app fetches that card again
- Then it gets the current card, the same bytes as the page's card now
- Test: apps/web/e2e/social-previews.spec.ts

## S513-08 · error

- Given a broken link, to a page that doesn't exist on xomoni.com
- When LinkedIn fetches it
- Then it answers 404, with noindex
- And it names no og:url and no canonical address, so the link never shows as the home page
- And a card's address for a service that doesn't exist answers 404 too, with no picture
- Test: apps/web/e2e/social-previews.spec.ts

## S513-09 · error

- Given a link to a month of the algorithm digest that has no digest
- When LinkedIn fetches it
- Then it answers 404, with noindex, and names no address of its own
- Test: apps/web/e2e/social-previews.spec.ts

## S513-10 · error

- Given a browser that can't reach Supabase at all
- When it opens /install
- Then the page's canonical address, og:url and card are all in its HTML, since none of them needs Supabase
- Test: apps/web/e2e/social-previews.spec.ts

## S513-11 · error

- Given a link to the dashboard, which only a signed-in person can open
- When an app fetches it, signed out
- Then it is sent to sign in (307, with the dashboard kept as where to go next)
- And the preview there is the sign-in page's, with og:url https://xomoni.com/login: neither the dashboard's nor the
  home page's
- Test: apps/web/e2e/social-previews.spec.ts

## S513-12 · security

- Given a person signed in to xomoni.com
- When the dashboard, one of its places, the account page, the billing page, the brand roadmap and the brand book's
  start are read
- Then each says noindex, nofollow
- And none names an og:url or a canonical address, so none ever claims to be the home page
- Test: apps/web/e2e/social-previews.spec.ts

## S513-13 · security

- Given a person signed in, and a visitor with no cookie
- When each fetches the home page's, /install's, /privacy's and /services/footprint's cards
- Then both get the same bytes: a card is drawn once when the site is built and holds nobody's data
- And the card sets no cookie and doesn't vary by cookie
- Test: apps/web/e2e/social-previews.spec.ts

## S513-14 · security

- Given the site's Cross-Origin-Resource-Policy
- When the cards, favicon.ico, the icon and the Apple touch icon are fetched
- Then they say cross-origin, so other sites may load them
- And every page, the dashboard's screenshots and robots.txt still say same-origin
- Test: apps/web/e2e/social-previews.spec.ts

## S513-15 · security

- Given every public page
- When its head is read
- Then no twitter:site or twitter:creator names an X account: no account is named until the maintainer confirms it
- Test: apps/web/e2e/social-previews.spec.ts

## S513-16 · security

- Given the pages kept out of search engines: /welcome, /connect, where the alerts and the weekly email stop, where
  emailed links land, and the console's sign-in
- When an app fetches them
- Then each still says noindex, and names no og:url and no canonical address
- Test: apps/web/e2e/social-previews.spec.ts

## S513-17 · empty

- Given a public page with no card of its own: sign-in, sign-up, the password reset, the digest, the plans
- When an app reads it
- Then it shows the site's card, the home page's, with its text alternative, never no picture
- And that card loads as a 1200 × 630 PNG
- Test: apps/web/e2e/social-previews.spec.ts

## S513-18 · empty

- Given an app that sends no user agent and no cookie at all
- When it fetches /risks
- Then it gets the whole preview: the page's own address, title, description and card
- Test: apps/web/e2e/social-previews.spec.ts

## S513-19 · cancel

- Given a visitor on the home page
- When they go to /install inside the site, then press Back
- Then the page's canonical address and og:url follow each page: /install's on /install, the home page's again once
  back, so the address they copy is shared as the page they are on
- Test: apps/web/e2e/social-previews.spec.ts

## S513-20 · cancel

- Given a visitor on /privacy
- When they go on to /terms inside the site, then press Back
- Then the page's title, description and card follow each page: /terms' on /terms, and /privacy's again once back,
  so a link copied after going back shares /privacy
- And nothing breaks the site's Content-Security-Policy or Trusted Types
- Test: apps/web/e2e/social-previews.spec.ts

## S513-21 · a11y

- Given a person who can't see a shared link's picture
- When their app reads any public page
- Then the card has a text alternative of its own, starting with Xomoni and saying what the card says, for Open Graph
  and for X alike
- And the page says it is in English
- Test: apps/web/e2e/social-previews.spec.ts

## S513-22 · a11y

- Given the home page, with its share card, canonical address and preview tags
- When axe checks it
- Then it finds no serious or critical violation
- Test: apps/web/e2e/social-previews.spec.ts

## S513-23 · browser

- Given X, Slack, Discord, WhatsApp, Telegram, iMessage, Bluesky and Mastodon, each with its own user agent
- When each fetches the home page, /install and /terms
- Then each finds the page's own preview in the head of the HTML, as LinkedIn does
- Test: apps/web/e2e/social-previews.spec.ts

## S513-24 · browser

- Given a page on another site in the browser, such as an app's web client showing a shared link
- When it shows /install's card and, for comparison, the dashboard's screenshot from xomoni.com
- Then the browser draws the card, 1200 pixels wide
- And it refuses the screenshot, which only xomoni.com's own pages may load
- Test: apps/web/e2e/social-previews.spec.ts

## S513-25 · persistence

- Given a visitor on /privacy
- When they reload it, and an app fetches its card twice
- Then the card's address is the same after the reload, and both fetches give the same bytes
- Test: apps/web/e2e/social-previews.spec.ts

## S513-26 · happy

- Given a search engine reading xomoni.com's sitemap.xml
- When it lists the pages to crawl
- Then it finds the services' hub and each service's page: /services, /services/brand-book, /services/footprint and /services/planning
- And each answers with its own address as its canonical
- Test: apps/web/e2e/social-previews.spec.ts
