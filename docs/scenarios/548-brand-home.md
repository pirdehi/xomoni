---
task: 548
title: 'BB.11 · Launch the brand book: Get your brand book on the home page, its section and its questions'
---

# The home page's way into the brand book

The home page as the founder's direction of 2026-12-02 tells it (#548): Xomoni designs a person's brand with them, gives them their brand book, and helps them live it on LinkedIn and X. With the brand book switched on, the hero's call to action is _Get your brand book_, through sign-up to the start page, with _See how it works_ beside it since #571 and _Sign in_ in the header. _How it works_ tells the service in four steps, each with where it stands (since the redesign of #577: your brand book, your content strategy, your publishing rhythm and your digital footprint, each leading to its chapter). _Your brand book_'s chapter shows what the book holds, by the framework's four layers, with the two lines it must always carry: _Brand insight, not a diagnosis. For people 18 and over._, and how its data is kept, linking the privacy policy's section. The questions about the brand book answer what it is, how long it takes, that it isn't a psychological test, who can see the answers, which AI writes it and where the data goes, editing, downloading and deleting it, and that it needs neither the extension nor an X or LinkedIn account. No price and no plan is named.

The end-to-end build has the brand book switched on (`BRAND_BOOK=on`). The home page is static: the server reads the switch from its environment, never from a request, so the end-to-end tests' cookie can't turn it off for the home page. The page with the switch off (_Create your account_, _Your brand book opens soon._, every brand step _Opening soon_, the brand book's questions replaced by _When does the brand book open?_, and no link into the brand book anywhere) is proven by the unit tests, in `apps/web/src/modules/landing/ui/home-page.test.tsx`, and the server's read of the switch, on, off and unset, in `apps/web/src/modules/landing/server/home.test.ts`. The rest of the new home page (the tools for LinkedIn and X, privacy and the questions about X) has its scenarios in [`528-home-brand-system.md`](528-home-brand-system.md).

The tests run xomoni.com in a real browser against the local Supabase stack, whose Mailpit receives the confirmation email. Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-548
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S548-01 · happy

- Given a visitor on a computer, with the brand book switched on
- When they open xomoni.com
- Then the page opens with the four questions every personal brand begins with (#571), and says Xomoni helps them
  answer them, step by step
- And its first call to action is Get your brand book, to /signup?next=%2Fbrand%2Fstart, with See how it works
  beside it, Sign in in the header, and how long it takes under them: four short tests and an interview, about 25
  minutes, saved as you go
- And the four questions run along the bottom in place of the four facts, and the hero offers no extension and
  never says starting with X
- Test: apps/web/e2e/brand-home.spec.ts

## S548-02 · happy

- Given a visitor on the home page
- When they press Get your brand book
- Then the sign-up page opens, keeping the start page for after
- And its Sign in, for someone who already has an account, keeps it too: /login?next=%2Fbrand%2Fstart
- Test: apps/web/e2e/brand-home.spec.ts

## S548-03 · happy

- Given a visitor on the home page
- When they read How it works
- Then four steps follow in order, Your brand book, Your content strategy, Your publishing rhythm and Your digital
  footprint, then where they lead
- And the brand book and the strategy say Available now, while the publishing rhythm says Coming next, with the brand
  coach available now, and the footprint is Available on X today
- Test: apps/web/e2e/brand-home.spec.ts

## S548-04 · happy

- Given a visitor on the home page
- When they reach Your brand book
- Then it is marked Available now, and lists the book's sections under Self, Substance, Position and Expression
- And it says Brand insight, not a diagnosis. For people 18 and over., and that the answers are kept on Xomoni's
  server, viewed only by its technical and support team to support them and develop the product with every view logged, never sold or shared outside Xomoni unless a court order requires it, sent to the AI processor Z.ai,
  and theirs to download or delete
- And How your brand data is kept opens the privacy policy at If you use the brand book
- Test: apps/web/e2e/brand-home.spec.ts

## S548-05 · happy

- Given a visitor reading the questions
- When they open each question about the brand book, from What is the brand book? to Do I need the extension, or my X
  or LinkedIn account?
- Then each opens with its answer, and the one about the AI links the privacy policy's brand book section
- And no question asks when the brand book opens, since it is open
- Test: apps/web/e2e/brand-home.spec.ts

## S548-06 · invalid

- Given a sign-up address whose next leads to another site, such as /signup?next=https%3A%2F%2Fevil.example%2Fsteal
- When the visitor looks at its Sign in, then signs up and confirms the email
- Then Sign in leads to /login with no next, and the confirmation lands on xomoni.com, never on the other site
- Test: apps/web/e2e/brand-home.spec.ts

## S548-07 · invalid

- Given an address for the home page with a next of its own and campaign parameters
- When a visitor opens it
- Then the page is the same, and its three ways in, in the hero, the brand book and the closing section, all lead to
  /signup?next=%2Fbrand%2Fstart exactly
- Test: apps/web/e2e/brand-home.spec.ts

## S548-08 · invalid

- Given a link straight to /#brand-book
- When a visitor follows it
- Then the page opens at the brand book, its heading in view below the site's header, not hidden under it
- Test: apps/web/e2e/brand-home.spec.ts

## S548-09 · error

- Given the site's scripts can't be loaded
- When a visitor opens the home page
- Then the page the server sent still has Get your brand book, the brand book's two lines and its privacy link
- And Get your brand book, a plain link, still opens the sign-up page with the start page kept
- Test: apps/web/e2e/brand-home.spec.ts

## S548-10 · error

- Given xomoni.com's accounts service can't be reached from the browser
- When a visitor opens the home page and presses Get your brand book
- Then the brand book's section shows as usual, and the sign-up page opens with the start page kept
- Test: apps/web/e2e/brand-home.spec.ts

## S548-11 · error

- Given the dashboard's screenshot can't be loaded
- When a visitor opens the home page
- Then the hero's way in, the brand book's section and the footprint's chapter with the tools are all there, and the
  screenshot's place keeps its description
- Test: apps/web/e2e/brand-home.spec.ts

## S548-12 · security

- Given a visitor reading the hero, How it works and the brand book, and opening every question about the brand book
- When they look where its links go and what the page asks of other sites
- Then every link stays on xomoni.com, and no request goes to any other site, not to Z.ai, the AI processor, nor
  anywhere but xomoni.com and its accounts service
- Test: apps/web/e2e/brand-home.spec.ts

## S548-13 · security

- Given the home page
- When its scripts are listed
- Then every script it loads comes from xomoni.com itself, and the browser reports no Content-Security-Policy
  violation
- Test: apps/web/e2e/brand-home.spec.ts

## S548-14 · security

- Given a signed-out visitor
- When they go straight to /brand/start
- Then they are sent to sign in first, with the start page kept for after, and see nothing of the brand book
- Test: apps/web/e2e/brand-home.spec.ts

## S548-15 · empty

- Given a first-time visitor, with no account
- When they open the home page
- Then nothing is kept in their browser, the header offers Sign in, the hero Get your brand book
- And How long does it take? says every answer is saved as it is given
- Test: apps/web/e2e/brand-home.spec.ts

## S548-16 · empty

- Given a visitor with neither the extension nor an X or LinkedIn account
- When they ask whether they need one
- Then the answer is no: the brand book uses nothing from X or LinkedIn, and no extension
- And no way into the brand book leads to the extension's install page
- Test: apps/web/e2e/brand-home.spec.ts

## S548-17 · cancel

- Given a visitor who opened What is the brand book? and then Who can see my answers?
- When they press Who can see my answers? again
- Then its answer closes, and What is the brand book? stays open
- Test: apps/web/e2e/brand-home.spec.ts

## S548-18 · cancel

- Given a visitor who pressed Get your brand book
- When they go back from the sign-up page without filling it in
- Then they are on the home page again, at its title, and nothing was sent to the accounts service
- Test: apps/web/e2e/brand-home.spec.ts

## S548-19 · a11y

- Given the home page in light and in dark mode, with Is it a psychological test? open
- When axe checks it
- Then it finds no serious or critical violation
- Test: apps/web/e2e/brand-home.spec.ts

## S548-20 · a11y

- Given a keyboard and no mouse
- When the visitor tabs from the top of the page
- Then Get your brand book is the first link reached in the page's main part, after the hero's Pause motion, and
  See how it works the next
- And the page has one main heading, and no heading level is skipped
- And Enter on Get your brand book opens the sign-up page
- Test: apps/web/e2e/brand-home.spec.ts

## S548-21 · browser

- Given a phone 390 pixels wide in dark mode
- When the visitor opens the home page
- Then Get your brand book is in view, the brand book's four layers stand side by side in a row that scrolls
  sideways, and nothing on the page is wider than the screen
- Test: apps/web/e2e/brand-home.spec.ts

## S548-22 · persistence

- Given a visitor with no account
- When they press Get your brand book, sign up, and open the confirmation email's link
- Then they land on Start your brand book, signed in
- And a reload keeps them there, still signed in
- Test: apps/web/e2e/brand-home.spec.ts
