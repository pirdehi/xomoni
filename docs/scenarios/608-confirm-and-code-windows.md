---
task: 608
title: The email confirmation and the two-step code in a modal, as the sign-in window is
crud: update
---

# The email confirmation and the two-step code in a modal

The founder asked on 2026-12-06, after #606, for the email confirmation and the two-step code to open as a modal too (#608, [ADR-0059](../adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)). After the password in the sign-in window over a page, the code window now takes its place over the same page. Opened directly (after the sign-in page of its own, Google, a redirect or a reload), the code page, and every emailed link's page, stand in a dialog over the home page's painting.

What the code and the links do is unchanged, and their own tests stay (`apps/web/e2e/two-factor.spec.ts`, `auth.spec.ts`). The data here is the account a confirmation link confirms (`update`).

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-608
```

CI runs every scenario in Chromium (`e2e`) and, on main, again in Microsoft Edge (`e2e-edge`).

## S608-01 · happy

- Given a person whose account has an authenticator app, with the sign-in window open over /risks
- When they sign in there with their password
- Then the code window takes the sign-in window's place over the same page, and the address is /login/two-factor
- And it shows One more step, Two-step verification, the lit door and Signing in as their email
- And /risks is still behind it, one window over it, with nothing scrolling sideways
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-02 · happy

- Given a person whose account has an authenticator app, with the code window open over the home page
- When they type the code from their app and press Verify
- Then their own pages open, signed in
- And the window is gone
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-03 · happy · update

- Given a person who just made an account with the sign-up page
- When they open the confirmation link from the email
- Then the window Confirm your email address stands in a dialog over the hero's painting, the traveller on its stairs
  behind it, with Almost there and the door
- And Confirm and continue opens their account
- And after signing out, their password signs in: the account is confirmed
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-04 · happy

- Given a person whose account has an authenticator app
- When they sign in with their password on the sign-in page of its own
- Then the code page loads anew as the code window in a dialog over the painting, not as a window over the sign-in page
- And the code from their app there opens their own pages
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-05 · happy

- Given a person who asked for a reset link
- When they open the emailed link and press Continue in its dialog over the painting
- Then the new-password page opens, loaded anew, with no dialog left over it
- And Back does not return to the used link's page
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-06 · invalid

- Given a person with the code window open over the home page
- When they type a wrong code and press Verify
- Then the window says the code didn't work, and stays over the page at /login/two-factor
- And the field is empty again, ready for the next code
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-07 · invalid

- Given a person with the code window open
- When they type a code with letters, and then one of three digits
- Then the field says the code has only numbers, and then that it has 6 digits
- And nothing is sent to Supabase
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-08 · invalid · update

- Given a person who just made an account
- When they open their confirmation link with its token changed and press Confirm and continue
- Then the dialog says the link is invalid, already used or expired, and its button can't be pressed again
- And nothing changed: their password does not sign in an account that isn't confirmed
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-09 · error

- Given a person with the code window open, while Supabase can't be reached
- When they type the code and press Verify
- Then the window says Something went wrong on our side. Try again in a moment., and stays
- And once Supabase is back, a code from the app signs them in
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-10 · error

- Given a person with the code window open, when Supabase answers that there were too many attempts
- When they press Verify
- Then the window says Too many attempts. Wait a minute and try again.
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-11 · error

- Given a person on the code page over the painting, opened directly, while Supabase can't be reached
- When they type the code and press Verify
- Then the dialog says Something went wrong on our side. Try again in a moment.
- And it stays, at /login/two-factor
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-12 · security

- Given a person signed in to an account without an authenticator app
- When they open /login/two-factor
- Then their own pages open, with no code field and no window
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-13 · security

- Given a person who signs in with the password and the code in the window over the home page
- When the code signs them in
- Then the browser asked only xomoni.com, Supabase and Cloudflare
- And the code was never in the page's address
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-14 · security

- Given a person who opens their confirmation link
- When they close its dialog, which goes to the home page, and open the link again
- Then the link still confirms the account: opening it used nothing up, only the click does
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-15 · security

- Given a person whose account has an authenticator app, sent to sign in with a next page on another site
- When they sign in and give the code
- Then their own pages on xomoni.com open, not the other site
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-16 · empty

- Given a person who just gave their password in the window over the home page
- When the code window opens
- Then its field is empty and has the focus, with no message and nothing marked wrong
- And Lost your authenticator app? is there
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-17 · empty

- Given a person on the sign-in page of its own
- When the code page opens over the painting after their password
- Then its field is empty and has the focus, with no message
- And the painting behind it holds nothing to reach: no link, button or field
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-18 · cancel

- Given a person with the code window open over /risks
- When they press Escape
- Then the window is gone and /risks is shown again
- And the sign-in isn't finished: the account's pages still ask for the code
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-19 · cancel

- Given a person on the code page over the painting
- When they press its Close button
- Then the home page opens, with no dialog
- And the code is still owed: the account's pages still ask for it
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-20 · cancel

- Given a person with the code window open
- When they press Sign out
- Then the home page opens, with no window
- And the account's pages ask to sign in again
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-21 · a11y

- Given a person using only the keyboard, with the sign-in window open over the home page
- When they type their email and password and press Enter
- Then the code window opens with the focus in its field
- And Tab goes round inside it: Verify, Lost your authenticator app?, Sign out, Close, the field
- And Escape closes it
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-22 · a11y

- Given the system in light mode
- When axe checks the code window over the home page, the code page over the painting and an emailed link's page
- Then it finds no serious violation
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-23 · a11y

- Given the system in dark mode
- When axe checks the same windows
- Then it finds no serious violation
- And the dialog over the painting is the same as in light mode: ink words, the orange button with cream words
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-24 · browser

- Given a person on a phone
- When the code window opens over the home page, and then an emailed link's page opens
- Then the code window is a sheet that fits the screen, its field and Verify in view
- And the dialog over the painting fits the phone's width, its button and Close in view, the hero's sky behind it
- And nothing scrolls sideways
- Test: apps/web/e2e/confirm-code-window.spec.ts

## S608-25 · persistence

- Given a person with the code window open over the home page
- When they reload
- Then the same code window stands in a dialog over the painting, at /login/two-factor, with no window over a page
- And the code from their app still signs them in
- Test: apps/web/e2e/confirm-code-window.spec.ts
