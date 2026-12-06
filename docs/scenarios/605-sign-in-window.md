---
task: 605
title: Sign in and sign up in a window over the page, Google first
crud: create
---

# Sign in and sign up in a window over the page

*Sign in* and the way to an account, on any page of xomoni.com, open a window over that page, as the founder asked on 2026-12-06 (#605, [ADR-0059](../adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)): a small window of the home page's painting, with the hero's lit door, the form on glass, and Google's button first. `/login` and `/signup` opened directly are the same window on a page of its own.

What signing in and signing up do is unchanged, and their own tests stay (`apps/web/e2e/auth.spec.ts`). The data here is the account a sign-up creates (`create`); signing in saves nothing.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-605
```

CI runs every scenario in Chromium (`e2e`) and, on main, again in Microsoft Edge (`e2e-edge`).

## S605-01 · happy

- Given a signed-out visitor on the home page, on a computer
- When they press Sign in in the header
- Then a window opens over the home page, named Sign in to Xomoni, and the address is /login
- And it shows the lit door at the top of its stairs, Welcome back and the title
- And Continue with Google comes first, then or, then the email and the password
- And the home page is still there behind it, and nothing scrolls sideways
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-02 · happy

- Given a person with an account, with the sign-in window open over the home page
- When they type their email and password and press Sign in
- Then their own pages open, signed in
- And the window is gone
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-03 · happy · create

- Given a visitor with the sign-up window open over the home page
- When they type a name, an email and a password and press Create account
- Then the window says Check your inbox, with their address, over the same page
- And the link in the email opens the new account
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-04 · happy

- Given a visitor with the sign-in window open
- When they press Continue with Google, its first button
- Then the browser goes to accounts.google.com
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-05 · happy

- Given a visitor with the sign-up window open
- When they press Sign up with Google, its first button
- Then the browser goes to accounts.google.com
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-06 · happy

- Given a visitor with the sign-up window open over the home page
- When they press Sign in under the form
- Then the sign-in window takes its place over the same page, at /login, and there is still one window
- And one step Back in the browser shows the home page with no window, not the sign-up again
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-07 · happy

- Given a visitor who opens /login directly
- When the page loads
- Then it is the same window on a page of its own: the logo, the door, the title as the page's heading, Continue with Google first, and no dialog
- And Create an account opens /signup as a page of its own, with Sign up with Google first, and no window over the sign-in
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-08 · happy

- Given a visitor reading /risks
- When they press Sign in in the header, then Close in the window
- Then the window opened over /risks
- And they are back on /risks, with no window
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-09 · invalid

- Given a person with an account, with the sign-in window open
- When they type their email and a wrong password and press Sign in
- Then the window says That email and password don't match an account.
- And it stays open over the same page, at /login
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-10 · invalid

- Given a visitor with the sign-in window open
- When they press Sign in with nothing typed
- Then the window asks for an email address and a password, and marks the email field
- And nothing else happens
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-11 · invalid · create

- Given a visitor with the sign-up window open
- When they type an email and the password short1 and press Create account
- Then the password field is marked, and the window does not say Check your inbox
- And no account was made: signing in with that email and password is refused
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-12 · invalid

- Given a visitor with the sign-up window open
- When they type an address that is no email, a good password, and press Create account
- Then the window says Enter a valid email address
- And it does not say Check your inbox
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-13 · error

- Given a person with the sign-in window open while Supabase can't be reached
- When they type their email and password and press Sign in
- Then the window says Something went wrong on our side. Try again in a moment., and stays open
- And once Supabase is back, pressing Sign in again signs them in
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-14 · error

- Given a visitor with the sign-in window open, after too many attempts
- When they press Sign in
- Then the window says Too many attempts. Wait a minute and try again.
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-15 · error

- Given a visitor whose browser can't load Cloudflare's security check
- When they open the sign-in window
- Then it says The security check didn't finish. and Sign in stays off, while Continue with Google can still be pressed
- And once Cloudflare can load, try again loads the sign-in afresh, at the same address, on a page of its own, where Sign in turns on
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-16 · error

- Given a person whose sign-in with Google was refused at Google
- When Google sends them back
- Then they are on the sign-in page, not a window, at /login
- And Sign-in with the provider didn't complete. Try again. comes first, above Continue with Google
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-17 · security

- Given a person on /login with a next that leads to another site
- When they look at Create an account, then sign in
- Then the link to the sign-up carries no next
- And they land on their own pages on xomoni.com
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-18 · security

- Given a person with the sign-in window open
- When they try a wrong password
- Then the browser asked only xomoni.com, Supabase and Cloudflare: no font or image service, and Google only when its button is pressed
- And the password field hides what is typed, and the address holds neither the password nor any query
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-19 · security

- Given a visitor with the sign-in window open
- When they sign in with an email no account has
- Then the window gives the same answer as for a wrong password
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-20 · security

- Given a person who signed in
- When they press Sign in at the foot of the home page
- Then no window opens and no sign-in shows
- And their own pages open
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-21 · empty

- Given a visitor who has typed nothing
- When they open the sign-in window
- Then the email and the password are empty, nothing is marked wrong and there is no message
- And Sign in turns on once the security check passes
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-22 · empty

- Given a visitor whose browser has JavaScript off
- When they follow Sign in from the home page
- Then the link leads to /login, the sign-in page
- And it shows the window with its door and title, and a note to turn JavaScript on
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-23 · cancel

- Given a visitor who scrolled to the foot of the home page, opened the sign-in window there and typed an email
- When they press Escape
- Then the window closes and the page is where it was, not scrolled
- And the focus is back on the Sign in they pressed
- And opened again, the window's email is empty
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-24 · cancel

- Given a visitor with the sign-in window open over the home page
- When they press Close, or click beside the window, or go Back in the browser
- Then each closes the window and shows the home page
- And they are still signed out
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-25 · cancel

- Given a visitor with the sign-in window open, an email half typed
- When they press Forgot password?
- Then the window Reset your password takes the sign-in window's place, over the same page (#606)
- And its Close button returns to the page, one step back, with nothing signed in or sent
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-26 · a11y

- Given a visitor in light mode
- When they open the sign-in window, get a refusal, change to the sign-up window, on a computer and then a phone
- Then axe finds no serious or critical violation at any step
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-27 · a11y

- Given a visitor whose system is in dark mode
- When they do the same
- Then axe finds no serious or critical violation at any step
- And the window is the same painting: the title, the labels, the fields and Google's button in its ink, Create account in its orange with cream words
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-28 · a11y

- Given a visitor using only the keyboard, with the focus on the header's Sign in
- When they press Enter, then Tab round the window, then Escape
- Then the focus starts on Continue with Google
- And Tab goes through the email, the password, its switch, Forgot password?, Sign in, Create an account, Terms, Privacy Policy and Close, then back to Continue with Google, never to the page behind
- And Escape closes the window and the focus is back on Sign in
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-29 · browser

- Given a visitor on a phone held upright
- When they open the sign-in window, then change to the sign-up
- Then the window is a sheet inside the screen, with the title, the door, Continue with Google and the email in view, and nothing scrolls sideways
- And the sign-up's sheet scrolls to Create account while the page behind does not move
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-30 · browser

- Given a visitor on a screen 600 px tall
- When they open the sign-up window
- Then the window is no taller than the screen, with the door in view
- And its form scrolls inside it to the Privacy Policy, and Close stays in view
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-32 · browser

- Given a visitor on a phone, using touch
- When they tap Sign in, tap Create an account, sign up, close the sheet, open it again and sign in
- Then each tap opens one painted sheet, with nothing scrolling sideways
- And the sign-up says Check your inbox, with their address
- And the sign-in opens their own pages, with no sheet left
- Test: apps/web/e2e/sign-in-window.spec.ts

## S605-31 · persistence

- Given a person with the sign-in window open and an email typed
- When they reload the page
- Then the address is still /login, now the sign-in page of its own, with an empty email and no dialog
- And signing in there works, and a reload after it keeps them signed in
- Test: apps/web/e2e/sign-in-window.spec.ts
