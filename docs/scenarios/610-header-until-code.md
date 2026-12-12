---
task: 610
title: The header shows Sign in until the code from the authenticator app is entered
crud: none (the header only shows the session: nothing is saved)
---

# The header shows Sign in until the code

The founder decided on 2026-12-06, after #608: until the code from the account's authenticator app is entered, the header shows Sign in, not the account (#610, [ADR-0036](../adr/0036-two-step-verification-with-an-authenticator-app.md)). Once the password was right, the header used to show the account menu and Dashboard, though every account page still asked for the code. Now a session that still owes the code counts as signed out for what pages show, and the header's Sign in leads to the code.

What the code does, and what the pages let in, is unchanged and keeps its own tests (`apps/web/e2e/two-factor.spec.ts`, `confirm-code-window.spec.ts`). Nothing is saved here: the header only reads the session.

Run them with:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-610
```

CI runs every scenario in Chromium (`e2e`) and, on main, again in Microsoft Edge (`e2e-edge`).

## S610-01 · happy

- Given a person whose account has an authenticator app, with the sign-in window open over /risks
- When they give their password, and then close the code window with Escape
- Then the header behind the code window already shows Sign in
- And once it is closed, the header shows Sign in, with no account menu, no Dashboard and nothing of the person
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-02 · happy

- Given a person who gave their password but not the code, back on /risks
- When they press the header's Sign in
- Then the code window opens over /risks, Signing in as their email, not the sign-in window or the painting
- And the code from their app there opens their own pages, the header showing their account menu
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-03 · happy

- Given a person with the code window open in one tab, and the home page in another, its header showing Sign in
- When they give the code in the first tab
- Then the other tab's header shows their account menu, with no reload
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-04 · happy

- Given a person whose account has no authenticator app
- When they sign in with their password in the window over the home page
- Then their own pages open with their account menu in the header, and no code is asked, as before
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-05 · invalid

- Given a person with the code window open
- When they type a wrong code and press Verify, and then close the window
- Then the window said the code didn't work, and the header still shows Sign in
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-06 · invalid

- Given a person with the code window open
- When they type a code with letters and press Verify, and then close the window
- Then the field said the code has only numbers, and nothing was sent to Supabase
- And the header still shows Sign in
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-07 · invalid

- Given a person signed in with their password and code, whose account has an authenticator app
- When the token in their session cookie can't be read, and they open the home page
- Then the header shows Sign in, as for a token below the code
- And their dashboard asks them to sign in
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-08 · error

- Given a person with the code window open, while Supabase can't be reached
- When they type the code and press Verify, and then close the window
- Then the window said Something went wrong on our side. Try again in a moment., and the header still shows Sign in
- And once Supabase is back, the header's Sign in opens the code, and the code signs them in
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-09 · error

- Given a person with the code window open, when Supabase answers that there were too many attempts
- When they press Verify, and then close the window
- Then the window said Too many attempts. Wait a minute and try again., and the header still shows Sign in
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-10 · error

- Given a person who gave their password but not the code
- When they reload the page while Supabase can't be reached from the browser
- Then the header still shows Sign in: it reads the session cookie alone
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-11 · security

- Given a person who gave their password but not the code
- When the header is shown
- Then it holds nothing of the person: no email, no Signed in as, no avatar and no account menu, in its text or its
  markup
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-12 · security

- Given a person who gave their password but not the code
- When they open /dashboard and /account by their address
- Then each opens the code page over the painting instead, bound for the page they asked for
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-13 · security

- Given a person who gave their password but not the code
- When the token in their session cookie is edited to claim the code was given, and they open /dashboard
- Then the sign-in page opens: the server refuses the edited token, whatever the header shows
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-14 · empty

- Given a visitor who never signed in
- When they press the header's Sign in
- Then the sign-in window opens at /login, and never the code window
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-15 · empty

- Given a person who gave their password but not the code
- When they open /install
- Then the getting-started checklist leaves Sign in to xomoni.com, or create a free account to do
- And after the code, the same step is done
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-16 · cancel

- Given a person who gave their password but not the code, who opened the code window from the header's Sign in on /risks
  and typed part of a code
- When they press Escape
- Then the window is gone, /risks is shown, and the focus is back on the header's Sign in
- And the header still shows Sign in
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-17 · cancel

- Given a person on the code page over the painting, after the sign-in page of its own
- When they press its Close button
- Then the home page opens, with Sign in in its header
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-18 · cancel

- Given a person with the code window open
- When they press Sign out
- Then the home page opens, with Sign in in its header
- And Sign in now opens the sign-in window, not the code: the half sign-in is over
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-19 · a11y

- Given a person using only the keyboard, who gave their password but not the code
- When they Tab to the header's Sign in and press Enter
- Then the code window opens with the focus in its field
- And typing the code and pressing Enter signs them in, the header showing their account menu
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-20 · a11y

- Given a person who gave their password but not the code
- When axe checks the home page with Sign in in its header, in light and in dark mode
- Then it finds no serious violation
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-21 · browser

- Given a person on a phone who gave their password but not the code, whose header offers Create account and Menu
- When they open the Menu and press its Sign in (in the drawer since #687)
- Then the code opens as a sheet that fits the screen, its field and Verify in view, with nothing sideways
- And the code from their app signs them in
- Test: apps/web/e2e/header-until-code.spec.ts

## S610-22 · persistence

- Given a person who gave their password but not the code
- When they reload the page
- Then the header still shows Sign in
- And after the code, the account menu stays in the header across a reload
- Test: apps/web/e2e/header-until-code.spec.ts
