---
task: 606
title: Forgot password and the other pages around signing in, painted as the sign-in window is
crud: update
---

# Forgot password and the other pages around signing in, in the sign-in window

The founder saw the sign-in window live on 2026-12-06 and asked for *Forgot password* and the rest of the pages around signing in to be designed the same way (#606, [ADR-0059](../adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)). *Forgot password?* in the sign-in window over a page now changes that window in place. Opened directly, and for every page that stood on the old card (the new password, the code, an emailed link, `/welcome`, `/connect` and the two emails' stop pages), the window stands on a page of its own.

What each page does is unchanged, and their own tests stay (`apps/web/e2e/auth.spec.ts`, `two-factor.spec.ts`, `welcome.spec.ts`, `connect.spec.ts`). The data here is the account's password, which a reset changes (`update`).

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-606
```

CI runs every scenario in Chromium (`e2e`) and, on main, again in Microsoft Edge (`e2e-edge`).

## S606-01 · happy

- Given a signed-out visitor with the sign-in window open over the home page
- When they press Forgot password?
- Then the window Reset your password takes its place, and the address is /forgot-password
- And it shows the lit door, Lost the key? and one email field, with no Google button and no password
- And the home page is still there behind it, and nothing scrolls sideways
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-02 · happy

- Given a person with an account, with the forgot-password window open over the home page
- When they type their email and press Send reset link
- Then the window says Check your inbox, naming the address, and stays over the page
- And the reset email arrives
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-03 · happy · update

- Given a person who asked for a reset link from the window
- When they open the emailed link, press Continue and save a new password
- Then the link's page and the new-password page are each the window on a page of its own, with the door
- And Your new password is saved shows on the account page
- And after signing out, the old password opens nothing and the new one opens the account
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-04 · happy

- Given a signed-out visitor
- When they open /forgot-password directly
- Then it is the same window on a page of its own, with the door and the stairs, and no window over it
- And its Sign in leads to the sign-in page, and Forgot password? there leads back to this page, each a page
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-05 · happy

- Given a visitor with the forgot-password window open over the home page
- When they press Sign in after Remembered it?
- Then the sign-in window takes its place, one window in the page
- And after changing back, one step Back closes the window and shows the home page
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-06 · happy

- Given a person who just signed up
- When they open the confirmation link from the email
- Then the window Confirm your email address is on a page of its own, with Almost there and the door
- And Confirm and continue opens their account
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-07 · happy

- Given a person whose account has an authenticator app
- When they sign in with their password from the window over the home page
- Then the window over the page is gone, and the code page is the window on a page of its own: One more step,
  Two-step verification, the door
- And the code from their app opens their own pages
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-08 · happy

- Given a signed-out visitor
- When they open /welcome, /connect, /weekly-email/stop and /health-alert/stop
- Then each is the window on a page of its own: its title, the small line over it, the door, and the logo leading home
- And nothing scrolls sideways
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-09 · invalid

- Given a visitor with the forgot-password window open
- When they type something that is no email address and press Send reset link
- Then the window says Enter a valid email address, at the field
- And nothing is sent, and the window stays
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-10 · invalid · update

- Given a person on the new-password page, reached from their reset email
- When they type a password of five characters and press Save new password
- Then the window says the password needs at least 10 characters, and the page stays
- And nothing was saved: the short password opens nothing, and the old one still opens the account
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-11 · invalid

- Given a visitor who opens an emailed link whose token was changed
- When they press Continue
- Then the window says the link is invalid, already used or expired, and the button can't be pressed again
- And a link of a kind the page does not know is worded as an account confirmation
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-12 · invalid

- Given a visitor who opens a stop page without the email's token
- When the weekly email's page or the alerts' page loads
- Then its window says This link isn't complete, and links to Reports or Settings
- And it offers no button to stop anything
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-13 · error

- Given a person on the page of their confirmation link, while Supabase can't be reached
- When they press Confirm and continue
- Then the window says Something went wrong on our side. Try again in a moment.
- And once Supabase is back, a reload offers the button again and the link, not used up, opens the account
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-14 · error

- Given a visitor with the forgot-password window open, when Supabase answers that there were too many requests
- When they press Send reset link
- Then the window says Too many attempts. Wait a minute and try again.
- And it does not say to check the inbox
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-15 · error

- Given a visitor whose network can't reach Cloudflare
- When they open the forgot-password window
- Then it says the security check didn't finish, and Send reset link can't be pressed
- And try again loads /forgot-password afresh, as a page of its own, where the check runs
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-30 · error

- Given a person with an account, with the forgot-password window open, while Supabase can't be reached
- When they press Send reset link
- Then the window says Check your inbox, as for any address, and shows no error
- And no email arrives: a failure is told no more than whether an account exists
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-16 · security

- Given a visitor with the forgot-password window open
- When they ask for a link for an address no account has
- Then the window gives the same answer as for a real account
- And no email is sent
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-17 · security

- Given a person who is signed in
- When they open /forgot-password
- Then their own pages open, with no window and no Reset your password
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-18 · security

- Given a visitor who asks for a reset link from the window
- When the link is sent
- Then the browser asked only xomoni.com, Supabase and Cloudflare
- And the email address is nowhere in the page's address
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-19 · security

- Given a signed-out visitor
- When they open /reset-password or /login/two-factor
- Then the sign-in opens, on a page of its own, bound for the page they asked for
- And neither the new-password form nor the code field is shown
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-20 · empty

- Given a visitor who typed half an email and a password in the sign-in window
- When they press Forgot password?
- Then the forgot-password window's email is empty, with no message and nothing marked wrong
- And Send reset link can be pressed once the security check has run
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-21 · empty

- Given a visitor whose browser has JavaScript off
- When they open /forgot-password
- Then the page the server sends is the window on a page of its own: the title, the door, the email field
- And Sign in is a plain link to /login
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-22 · cancel

- Given a visitor far down the home page, who went from the sign-in window to the forgot-password window and typed an
  email
- When they press Escape
- Then the window is gone, the page is where it was, and focus is back on the Sign in they pressed first
- And opening the windows again shows empty fields
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-23 · cancel

- Given a person with an account who typed their email in the forgot-password window but did not send it
- When they press Close, and another time click beside the window
- Then each closes the window and shows the home page
- And no reset email is sent
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-24 · a11y

- Given the system in light mode
- When axe checks the forgot-password window over the home page, empty and after sending, then each page of its own on
  a computer, then /forgot-password on a phone
- Then it finds no serious violation
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-25 · a11y

- Given the system in dark mode
- When axe checks the same windows and pages
- Then it finds no serious violation
- And the window is the same painting as in light mode: ink words, the orange button with cream words
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-26 · a11y

- Given a visitor using only the keyboard, with the sign-in window open
- When they Tab to Forgot password? and press Enter
- Then focus is in the new window, on its email field
- And Tab goes round inside it: Send reset link, Sign in, Close, the email
- And Escape closes it and puts focus back on the header's Sign in
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-27 · browser

- Given a visitor on a phone
- When they open the forgot-password window, and then each page of its own
- Then the window is a sheet that fits the screen, with the door, the title, the email and the button in view
- And every page fits the phone's width, with nothing sideways
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-28 · browser

- Given a person with an account on a phone, by touch
- When they tap Sign in, then Forgot password?, type their email and tap Send reset link
- Then the sheet changes in place, says Check your inbox, and the email arrives
- And a tap on Close shows the home page
- Test: apps/web/e2e/auth-pages-window.spec.ts

## S606-29 · persistence

- Given a person with the forgot-password window open over the home page, an email typed
- When they reload
- Then the same window is on a page of its own, with no window over it and the email empty
- And the link can still be sent from there, and arrives
- Test: apps/web/e2e/auth-pages-window.spec.ts
