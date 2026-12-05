---
task: 528
title: The home page tells Xomoni as Your Brand Management System
---

# The home page: Your Brand Management System

The home page tells Xomoni as _Your Brand Management System_ (#528). On 2026-12-02 the founder's direction made it brand first (#548): Xomoni designs a person's brand with them, gives them their brand book, and helps them live it on LinkedIn and X. Under the hero, _How it works_ tells the service in four steps since the redesign of 2026-12-05 (#577), your brand book, your content strategy, your publishing rhythm and your digital footprint, each with where it stands and a link to its chapter below. The digital footprint's chapter holds the tools for LinkedIn and X: what works on X today through the extension is _Available on X today_, and replying from one place and LinkedIn are _Coming_, LinkedIn only through its official data export and APIs. Everything about X is there with them: the risk and _Read the risks_, _Get the extension_, and, folded, how the extension works on X with the dashboard's screenshot and _Safety on X_. The page offers nothing that doesn't exist: no button or form on a step or a tool that isn't here yet, the steps' links lead only to their chapters, and no request goes to any platform. These scenarios were rewritten for #548's page and again for #577's, keeping what each proved; the brand book's own are in [`548-brand-home.md`](548-brand-home.md), the redesign's in [`577-home-steps.md`](577-home-steps.md).

The tests run xomoni.com in a real browser, with the brand book switched on as in the end-to-end build. No account is needed. Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-528
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S528-01 · happy

- Given a visitor on a computer
- When they open xomoni.com
- Then the tab says Xomoni — Your Brand Management System, and the page opens with the four questions every
  personal brand begins with, under Personal branding · Your brand book first (#571)
- And the hero says Xomoni helps them answer them, the page says what Xomoni does for their brand on LinkedIn and X,
  and it never says starting with X
- Test: apps/web/e2e/home-brand.spec.ts

## S528-02 · happy

- Given a visitor on the home page
- When they scroll past the hero
- Then the next section is How it works, with four steps in order, from Your brand book to Your digital footprint
- And Your publishing rhythm is marked coming next, and promises nothing posted without the person's approval
- Test: apps/web/e2e/home-brand.spec.ts

## S528-03 · happy

- Given a visitor on the home page
- When they reach the tools for LinkedIn and X, in the digital footprint's chapter
- Then the post history, the activity and the archive are Available on X today
- And replying from one place is Coming, each reply only after the person approves it
- And LinkedIn is Coming, only through LinkedIn's official data export and APIs, and Xomoni never runs on LinkedIn's
  pages
- And the page says Xomoni isn't affiliated with X Corp. or LinkedIn Corporation
- Test: apps/web/e2e/home-brand.spec.ts

## S528-04 · happy

- Given a visitor reading the questions
- When they open Will Xomoni post for me?
- Then the answer says not today, and that later each post and its time is approved by the person and published only
  through LinkedIn's or X's official API
- Test: apps/web/e2e/home-brand.spec.ts

## S528-05 · invalid

- Given an old link to the home page's #what, from before #548
- When a visitor follows it
- Then the page opens at the digital footprint's chapter, with the tools for LinkedIn and X, which took the place of
  what works today
- Test: apps/web/e2e/home-brand.spec.ts

## S528-06 · invalid

- Given an old link straight to /#brand, from before #548
- When a visitor follows it
- Then the page opens at How it works, its heading in view below the site's header, not hidden under it
- Test: apps/web/e2e/home-brand.spec.ts

## S528-07 · invalid

- Given an address with a referral and campaign parameters, such as ?ref=linkedin&utm_source=x
- When a visitor opens it
- Then the home page is the same, and nothing of the address is added to its install link, which still leads to
  /install
- Test: apps/web/e2e/home-brand.spec.ts

## S528-08 · error

- Given the dashboard's screenshot can't be loaded
- When a visitor opens the home page
- Then the hero, the tools and the install button are still there, and the screenshot's place, in How it works on X,
  keeps its description
- Test: apps/web/e2e/home-brand.spec.ts

## S528-09 · error

- Given the site's scripts can't be loaded
- When a visitor opens the home page
- Then the page the server sent still tells the story: the title, the four steps, the three tools available on X
  today, and an install link to /install
- Test: apps/web/e2e/home-brand.spec.ts

## S528-10 · error

- Given xomoni.com's accounts service can't be reached
- When a signed-out visitor opens the home page
- Then the whole page shows as usual, and the header still offers Sign in
- Test: apps/web/e2e/home-brand.spec.ts

## S528-11 · security

- Given a visitor reading the whole home page
- When they scroll to the end and open every question
- Then no request goes to X, LinkedIn, Instagram or any other site: only to xomoni.com itself and its accounts
  service
- Test: apps/web/e2e/home-brand.spec.ts

## S528-12 · security

- Given the steps and the tools, some of them still coming
- When a visitor looks for a way to start one of them
- Then neither How it works nor the tools' cards has a button or form, the tools' cards have no link, and the steps'
  links lead only to their chapters on the page: nothing coming can be signed up for, bought or started there
- Test: apps/web/e2e/home-brand.spec.ts

## S528-13 · security

- Given the rule that platforms are named in words only
- When a visitor reads the home page
- Then the dashboard's screenshot is its only picture, and no step or tool shows a platform's logo
- Test: apps/web/e2e/home-brand.spec.ts

## S528-14 · empty

- Given no store lists Xomoni yet
- When a visitor looks for how to get the extension
- Then its one install button, with the tools, leads to /install, and says the Chrome Web Store listing is coming soon
- Test: apps/web/e2e/home-brand.spec.ts

## S528-15 · empty

- Given a first-time visitor with no account
- When they open the home page
- Then the header offers Sign in, and so does the closing call to action, at /login, and Who is Xomoni for? says the
  tools for X work for anyone with an X account
- Test: apps/web/e2e/home-brand.spec.ts

## S528-16 · cancel

- Given a visitor who opened Does an AI read my X posts?
- When they press it again
- Then its answer closes, and the answer they opened before it stays open
- Test: apps/web/e2e/home-brand.spec.ts

## S528-17 · cancel

- Given a visitor who followed Read the risks from the risk line in the digital footprint's chapter
- When they go back
- Then they are on the home page again
- Test: apps/web/e2e/home-brand.spec.ts

## S528-18 · a11y

- Given the home page in light and in dark mode
- When axe checks it
- Then it finds no serious or critical violation
- Test: apps/web/e2e/home-brand.spec.ts

## S528-19 · a11y

- Given a keyboard and no mouse
- When the visitor tabs from the top of the page
- Then Get your brand book is reached in the hero, then Get the extension with the tools, the steps' list has its
  name, and a question opens with Enter and closes with Space
- Test: apps/web/e2e/home-brand.spec.ts

## S528-20 · browser

- Given a phone 390 pixels wide in dark mode
- When the visitor reads the steps and the tools
- Then the steps stand one under another, the tools stand side by side in a row that scrolls sideways, and nothing
  on the page is wider than the screen
- Test: apps/web/e2e/home-brand.spec.ts

## S528-21 · persistence

- Given a visitor on the home page who opened Will Xomoni post for me?
- When they open xomoni.com/#how in a second tab
- Then the second tab opens at How it works with that question closed: the page keeps nothing of a visit
- And the first tab still has the question open
- Test: apps/web/e2e/home-brand.spec.ts
