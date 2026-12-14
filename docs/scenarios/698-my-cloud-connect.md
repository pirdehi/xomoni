---
task: 698
title: 'My Cloud: connect Telegram behind two locks'
crud: create, read, update, delete
---

# My Cloud: connect Telegram behind two locks

The founder approved the model on 2026-12-13 (#698, [ADR-0069](../adr/0069-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md)). On `/brand/cloud` the person connects their Telegram's Saved Messages from their own browser:

1. They scan a QR code with Telegram on their phone, and type their cloud password if their account has one.
2. They choose a My Cloud passphrase.
3. The browser locks the session with the passphrase.
4. The server seals it again and keeps it.

On any device where they sign in to Xomoni, the passphrase opens it again. *Lock* closes the connection in that browser. *Disconnect* ends the session at Telegram and deletes what Xomoni kept.

The data is the person's locked session:

- connecting saves it (`create`);
- unlocking reads it (`read`);
- connecting again replaces it (`update`);
- disconnecting deletes it (`delete`).

The tests run against the local stack, with the in-memory Telegram that `XOMONI_E2E_FAKE_TELEGRAM=1` selects (never in production). No test reaches Telegram. People are made through the database's own functions as themselves (`apps/web/e2e/support/`). A test reads a row with the tests' service role only to prove what was saved or deleted.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-698
```

## S698-01 · happy · create

- Given a signed-in person who never connected My Cloud
- When they choose *Connect Telegram*, the QR code is scanned, and they choose a passphrase and confirm it
- Then My Cloud says it is connected, and the database holds one row for them whose sealed value contains neither the session nor the passphrase
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-02 · happy · read

- Given a person who connected My Cloud
- When they reload the page and type their passphrase
- Then My Cloud opens connected again, with no new QR code
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-03 · happy

- Given a person whose Telegram account has a cloud password
- When the QR code is scanned
- Then My Cloud asks for the cloud password, with Telegram's hint, and says it goes only to Telegram; with the right one they go on to choose a passphrase and connect
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-04 · happy · update

- Given a person who connected My Cloud and forgot their passphrase
- When they choose *Forgot your passphrase?*, connect again by QR and choose a new passphrase
- Then the new passphrase opens My Cloud, the old one doesn't, and their row's sealed value has changed
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-05 · happy · delete

- Given a connected person
- When they choose *Disconnect* and confirm
- Then My Cloud shows its introduction again, their row is gone from the database, and the session is ended at Telegram
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-06 · invalid · create

- Given a person choosing a passphrase
- When they type one shorter than 8 characters
- Then My Cloud says how long it must be, and nothing is saved
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-07 · invalid · update

- Given a person who connected My Cloud, connecting again by QR to replace it, and choosing a new passphrase
- When the confirmation doesn't match
- Then My Cloud says so and changes nothing until they match; then the new session replaces the row
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-08 · invalid · read

- Given a person with a saved session
- When they type a wrong passphrase
- Then My Cloud says that passphrase doesn't open it, stays locked, and the right one still opens it
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-09 · invalid

- Given a person whose Telegram account has a cloud password
- When they type a wrong one
- Then My Cloud says it was wrong and asks again, and the right one connects
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-10 · error · create

- Given a person who has scanned the QR code and chosen a passphrase
- When saving fails because the network is down
- Then My Cloud says it couldn't save, no row is kept, and trying again once the network is back connects
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-11 · error · read

- Given a person with a saved session
- When Telegram can't be reached as they unlock
- Then My Cloud says Telegram can't be reached and offers to try again; their row stays, and trying again connects
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-12 · error

- Given a person who ended Xomoni's session from Telegram's own Devices list
- When they unlock My Cloud
- Then My Cloud says the session was ended in Telegram, deletes their row, and offers to connect again
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-13 · security · read

- Given one person who connected My Cloud and another signed in elsewhere
- When the other person opens My Cloud, and reads the first person's row with their own session
- Then they see My Cloud's introduction, not an unlock form, and Row Level Security gives them nothing
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-14 · security

- Given a visitor who isn't signed in
- When they open `/brand/cloud`
- Then they are taken to sign in, and nothing of My Cloud is shown
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-15 · security · read

- Given a person who has opened their session ten times in the last hour
- When they unlock again
- Then My Cloud says they have unlocked too often and to try again later, and the session isn't returned
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-16 · security

- Given a person connecting and unlocking My Cloud
- When every request the page sends to xomoni.com is recorded
- Then none carries the passphrase, the cloud password or the session, only the locked envelope
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-17 · security

- Given the site's pages
- When `/brand/cloud` and another brand page are loaded
- Then only `/brand/cloud`'s Content-Security-Policy lets the page reach Telegram's WebSockets and run WebAssembly, and both keep Trusted Types
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-18 · error · delete

- Given a connected person
- When they disconnect while saving can't reach Xomoni
- Then My Cloud says it couldn't disconnect, and their row stays until a later try succeeds
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-19 · empty

- Given a signed-in person who never connected My Cloud
- When they open My Cloud
- Then they see what it is, what Xomoni keeps (only the locked session, never their files) and that it uses the Telegram API and isn't affiliated with Telegram, with *Connect Telegram*, and no unlock form or invented files
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-20 · empty

- Given a connected person whose Saved Messages hold no file
- When they look below *Connected*
- Then the place for their files says there are no files in their Saved Messages yet, with no sample files (#699 lists them when there are)
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-21 · cancel

- Given a person looking at the QR code
- When they choose *Cancel*
- Then My Cloud shows its introduction again and nothing is saved
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-22 · cancel · delete

- Given a connected person who chose *Disconnect*
- When they cancel the confirmation, or press Escape
- Then they stay connected and their row stays
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-23 · a11y

- Given a person using only the keyboard
- When they connect, choose a passphrase, lock and unlock
- Then every step is reachable by keyboard, focus moves to each step's heading, and axe finds no violation
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-24 · a11y

- Given a person on a phone 360 pixels wide
- When they go through the QR code, the passphrase and *Connected*
- Then nothing is cut off or scrolls sideways, and axe finds no violation
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-25 · browser · read

- Given a person who connected My Cloud in one browser
- When they sign in in another browser and type their passphrase
- Then My Cloud opens connected there too, with no QR code
- Test: apps/web/e2e/my-cloud-connect.spec.ts

## S698-26 · persistence · read

- Given a connected person
- When they choose *Lock*, then reload
- Then My Cloud asks for the passphrase again, and neither the session nor the passphrase is in the page's localStorage, sessionStorage, IndexedDB or cookies
- Test: apps/web/e2e/my-cloud-connect.spec.ts
