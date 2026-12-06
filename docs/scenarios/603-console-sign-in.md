---
task: 603
title: "The console's sign-in, painted as the home page is"
crud: none (a sign-in form: nothing the person types is saved)
---

# The console's sign-in, painted as the home page is

The console's own sign-in at `/product/login` (#516), redesigned after the home page as the founder asked on 2026-12-06 (#603, [ADR-0058](../adr/0058-a-sign-in-page-on-the-painting.md)): the hero's sky, door, stairs and traveller behind the page, the title in the hero's serif with its last word in italic over the orange squiggle, and the form on a glass card. On a phone and an upright tablet the title comes first, then the scene, then the form on glass over the scene's foot. The page is the same in light and dark, as the sky is, and nothing on it moves.

What the sign-in does is unchanged: email, password and the security check, no Google and no sign-up; one answer for wrong details and for an account that isn't a super-admin, which is signed out again at once; `next` followed only to a console page. Its own tests are in `apps/web/e2e/admin-console.spec.ts`; these scenarios prove it on the painted page.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-603
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S603-01 · happy

- Given a visitor on a computer
- When they open /product/login
- Then the page is the home page's painting: the sky, the door with its light, the stairs and the traveller, all in view
- And the title Xomoni console, For Xomoni's team over it, and the form on a glass card beside the door, never over it
- And nothing scrolls sideways
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-02 · happy

- Given a super-admin on /product/login
- When they type their email and password and press Open the console
- Then the console's overview opens at /product
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-03 · happy

- Given a signed-out super-admin who opened /product/users
- When they are sent to /product/login and sign in
- Then /product/users opens
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-04 · happy

- Given a visitor on /product/login who isn't on the team
- When they press Sign in to your account, under Not on the team?
- Then /login opens, with its Sign in button
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-05 · invalid

- Given a super-admin on /product/login
- When they sign in with a wrong password
- Then the card says These details don't open the console.
- And the page stays, painted as before, with their email still in its field
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-06 · invalid

- Given a visitor on /product/login
- When they press Open the console with nothing typed
- Then the card says Enter your email and password., and the page stays
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-07 · invalid

- Given a visitor on /product/login
- When they type only an email and press Open the console
- Then the card says Enter your email and password.
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-08 · invalid

- Given a visitor on /product/login
- When they sign in with an email no account has
- Then the card says These details don't open the console., the same as for a wrong password
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-09 · error

- Given a super-admin on /product/login while Supabase can't be reached
- When they press Open the console
- Then the card says Something went wrong on our side. Try again in a moment., and the page stays
- And once Supabase is back, pressing the button again opens the console
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-10 · error

- Given a visitor on /product/login whom Supabase answers with too many requests
- When they press Open the console
- Then the card says Too many attempts. Wait a minute and try again.
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-11 · error

- Given a visitor whose network can't reach Cloudflare
- When they open /product/login
- Then the card says The security check didn't finish., and Open the console stays off
- And the painting and the fields show all the same
- And once Cloudflare is reachable, try again turns the button on
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-12 · security

- Given a person with an ordinary Xomoni account
- When they sign in on /product/login with their right password
- Then the card says These details don't open the console., exactly as for a wrong password
- And they are signed out again: /dashboard sends them to /login
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-13 · security

- Given a super-admin on /product/login?next=https://evil.example/
- When they sign in
- Then the console's overview opens on xomoni.com, never the other site
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-14 · security

- Given a visitor on /product/login
- When the page loads and they are refused once
- Then the browser asked only xomoni.com, Supabase Auth and Cloudflare's security check: the painting, its fonts and the logo come from xomoni.com
- And the password is masked, and neither it nor anything else is added to the address
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-15 · empty

- Given a visitor who opens /product/login for the first time
- When the page has loaded
- Then both fields are empty and the card shows no message
- And Open the console turns on once the security check has passed
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-16 · empty

- Given a visitor with JavaScript turned off
- When they open /product/login
- Then the title, the door and the traveller show
- And a note says to turn on JavaScript to continue, and Sign in to your account leads to /login
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-17 · cancel

- Given a super-admin who was just refused for a wrong password
- When they type the right one and press Open the console
- Then the message goes and the console opens
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-18 · cancel

- Given a visitor who typed a password on /product/login
- When they press Show password, then Hide password
- Then the password shows as typed, then is masked again
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-19 · cancel

- Given a visitor who typed an email on /product/login and changed their mind
- When they press the logo
- Then the home page opens, and they are still signed out: /product sends them to the sign-in, its fields empty
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-20 · a11y

- Given a super-admin on /product/login, using only the keyboard
- When they press Tab
- Then the focus goes to the logo, the email, the password, Show password, Open the console and Sign in to your account, in that order
- And Enter on Open the console opens the console
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-21 · a11y

- Given a visitor in light mode
- When axe-core checks /product/login as it opens, with a refusal shown, and at a phone's width
- Then it finds no serious or critical violation
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-22 · a11y

- Given a visitor in dark mode
- When axe-core checks /product/login as it opens, with a refusal shown, and at a phone's width
- Then it finds no serious or critical violation
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-23 · browser

- Given a visitor whose system is in dark mode
- When they open /product/login
- Then it is the same painting: the title, the labels, what they type, the logo and the link are in the painting's ink
- And Open the console is the hero's orange with cream words
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-24 · a11y

- Given a visitor on /product/login
- When the page has loaded
- Then no cloud drifts and no light breathes: nothing on the page moves
- And there is no Pause motion button, as there is nothing to pause
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-25 · browser

- Given a visitor on a phone held upright
- When they open /product/login
- Then the title, the door, the traveller and the email field are on the first screen, the scene above the form
- And nothing scrolls sideways, at 390 px and at 320 px, where Open the console is a scroll away
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-26 · persistence

- Given a super-admin who signed in on /product/login
- When they reload the console, then open /product/login again
- Then the console still shows, and the sign-in sends them straight on to /product
- Test: apps/web/e2e/console-sign-in.spec.ts

## S603-27 · persistence

- Given a visitor who was just refused
- When they reload /product/login
- Then the message is gone and the password field is empty
- Test: apps/web/e2e/console-sign-in.spec.ts
