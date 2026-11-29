---
task: 528
title: The home page tells Xomoni as Your Brand Management System
---

# The home page: Your Brand Management System

The home page tells Xomoni as *Your Brand Management System* (#528), for founders and freelancers who build their brand on LinkedIn and X. Right after the hero, the brand system goes step by step, from the person's own record to a daily AI agent. A step that works in part today shows X's own line for one pillar under *On X today*. A planned step is an outline marked *Planned*, with no date. Then come what works today (the five pillars) and the places: X today, LinkedIn next, then Instagram, email and what search shows for a name. The page offers nothing that doesn't exist: no sign-up and no button for a planned part, and no request to any platform.

The tests run xomoni.com in a real browser. No account is needed. Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-528
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S528-01 · happy

- Given a visitor on a computer
- When they open xomoni.com
- Then the tab says Xomoni — Your Brand Management System, and the page opens with Run your personal brand as one
  system, starting with X. under the badge Your Brand Management System · Free and open source
- And the lead says who it is for, founders and freelancers on LinkedIn and X, what works on X today, and that
  LinkedIn, a brand book and a daily AI agent are planned next
- Test: apps/web/e2e/home-brand.spec.ts

## S528-02 · happy

- Given a visitor on the home page
- When they scroll past the hero
- Then the next section is Your Brand Management System, with six steps in order, from Bring your record to A daily
  AI agent
- And three steps say Started on X, each with X's line under On X today and then what is planned, and three are
  outlines marked Planned
- Test: apps/web/e2e/home-brand.spec.ts

## S528-03 · happy

- Given a visitor on the home page
- When they reach Where it works
- Then X is marked Today, LinkedIn Next and everywhere else the brand lives Later
- And LinkedIn's card says it is not available yet, would use only LinkedIn's official data export and API, and that
  Xomoni never runs on LinkedIn's pages
- And the page says Xomoni isn't affiliated with X Corp. or LinkedIn Corporation
- Test: apps/web/e2e/home-brand.spec.ts

## S528-04 · happy

- Given a visitor reading the questions
- When they open Will Xomoni post for me?
- Then the answer says not today, and that later each post and its time is approved by the person and published only
  through LinkedIn's or X's official API
- Test: apps/web/e2e/home-brand.spec.ts

## S528-05 · invalid

- Given an old link to the home page's #what
- When a visitor follows it
- Then the page opens at the five pillars, now titled What works today, each with what it is on X today
- Test: apps/web/e2e/home-brand.spec.ts

## S528-06 · invalid

- Given a link straight to /#brand
- When a visitor follows it
- Then the page opens at the brand system, its heading in view below the site's header, not hidden under it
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
- Then the hero, its actions and the brand steps are still there, and the screenshot's place keeps its description
- Test: apps/web/e2e/home-brand.spec.ts

## S528-09 · error

- Given the site's scripts can't be loaded
- When a visitor opens the home page
- Then the page the server sent still tells the story: the title, the six brand steps with Started on X and Planned,
  the places, and an install link to /install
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

- Given the brand system, which is mostly planned
- When a visitor looks for a way to start a planned part
- Then the brand section has no link, button or form: nothing planned can be signed up for, bought or started
- Test: apps/web/e2e/home-brand.spec.ts

## S528-13 · security

- Given the rule that platforms are named in words only
- When a visitor reads the home page
- Then the dashboard's screenshot is its only picture, and no step or place shows a platform's logo
- Test: apps/web/e2e/home-brand.spec.ts

## S528-14 · empty

- Given no store lists Xomoni yet
- When a visitor looks for how to get it
- Then both install buttons lead to /install, and the hero says the Chrome Web Store listing is coming soon
- Test: apps/web/e2e/home-brand.spec.ts

## S528-15 · empty

- Given a first-time visitor with no account
- When they open the home page
- Then the header offers Sign in, the hero Sign in to your dashboard at /login, and Who is Xomoni for? says anyone with
  an X account can use what works today
- Test: apps/web/e2e/home-brand.spec.ts

## S528-16 · cancel

- Given a visitor who opened Does an AI read my posts?
- When they press it again
- Then its answer closes, and the answer they opened before it stays open
- Test: apps/web/e2e/home-brand.spec.ts

## S528-17 · cancel

- Given a visitor who followed Read the risks from the hero
- When they go back
- Then they are on the home page again, at its title
- Test: apps/web/e2e/home-brand.spec.ts

## S528-18 · a11y

- Given the home page in light and in dark mode
- When axe checks it
- Then it finds no serious or critical violation
- Test: apps/web/e2e/home-brand.spec.ts

## S528-19 · a11y

- Given a keyboard and no mouse
- When the visitor tabs from the top of the page
- Then Get the extension and Sign in to your dashboard are reached in the hero, the brand steps' list has its name,
  and a question opens with Enter and closes with Space
- Test: apps/web/e2e/home-brand.spec.ts

## S528-20 · browser

- Given a phone 390 pixels wide in dark mode
- When the visitor reads the brand system
- Then the steps stand one under another, and nothing on the page is wider than the screen
- Test: apps/web/e2e/home-brand.spec.ts

## S528-21 · persistence

- Given a visitor on the home page who opened Will Xomoni post for me?
- When they open xomoni.com/#brand in a second tab
- Then the second tab opens at the brand system with that question closed: the page keeps nothing of a visit
- And the first tab still has the question open
- Test: apps/web/e2e/home-brand.spec.ts
