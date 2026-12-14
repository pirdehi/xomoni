---
task: 699
title: 'My Cloud: the files in Saved Messages, with icons by kind'
crud: read
---

# My Cloud: the files in Saved Messages

Once connected (#698), My Cloud lists the files in the person's Telegram Saved Messages (#699, [ADR-0069](../adr/0069-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md)).

- **Order and pages.** Newest first, 50 at a time, with more as the person scrolls or chooses *Show more*.
- **What each file shows.** Its name, an icon for its kind (picture, video, audio, PDF, document, spreadsheet, presentation, archive, code, text or other), its size and its date. A photo or voice message without a name is named by its kind and time.
- **What isn't a file.** Text messages, stickers, contacts, locations and polls, and My Cloud's own folder index.

The browser reads the list straight from Telegram. No name, size or date reaches Xomoni's servers, and nothing of it is kept in the browser's storage. The data is the person's files, which the page only reads (`read`): it can't change or delete them here.

The tests run against the local stack with the in-memory Telegram (`XOMONI_E2E_FAKE_TELEGRAM=1`), whose Saved Messages each test fills with the files it needs.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-699
```

## S699-01 · happy · read

- Given a connected person whose Saved Messages hold files of several kinds
- When My Cloud opens
- Then it lists them newest first, each with its name, an icon for its kind, its size and its date
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-02 · happy

- Given Saved Messages holding a photo and a voice message, neither with a name
- When My Cloud lists them
- Then they read as their kind and the time they were sent, such as *Photo 2026-12-14 09.05*
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-03 · happy · read

- Given Saved Messages with 120 files
- When the person scrolls to the end of the list, or chooses *Show more*
- Then the next 50 follow, then the last 20, with no file twice, and the list says that's all
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-04 · happy

- Given one file of each kind
- When My Cloud lists them
- Then each kind has its own icon, and the icon's kind is named for screen readers
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-05 · invalid

- Given Saved Messages with text messages, a sticker, a contact, a location and a poll among the files
- When My Cloud lists them
- Then only the files are listed
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-06 · invalid

- Given Saved Messages holding My Cloud's folder index, `xomoni-my-cloud.json`
- When My Cloud lists the files
- Then the index isn't among them
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-07 · security · read

- Given one person whose My Cloud lists their files, and another person signed in elsewhere
- When the other person opens My Cloud
- Then they see My Cloud's introduction, never the first person's files
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-08 · error · read

- Given a connected person
- When Telegram can't be reached as their files are read
- Then My Cloud says it couldn't read them and offers *Try again*, which lists them once Telegram answers
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-09 · error

- Given a connected person
- When Telegram asks My Cloud to wait longer than a minute
- Then My Cloud says how long Telegram asked it to wait, and *Try again* is offered once that time has passed
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-10 · error

- Given a connected person who ends Xomoni's session from Telegram's Devices
- When My Cloud next reads their files
- Then it says the session was ended in Telegram, deletes the saved session, and offers to connect again
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-11 · security

- Given a connected person whose files are listed and paged
- When every request the page sends to xomoni.com is recorded
- Then no file's name or size is in any of them
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-12 · security

- Given a file named like markup, `<img src=x onerror=alert(1)>.pdf`
- When My Cloud lists it
- Then the name is shown as plain text, and nothing runs
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-13 · invalid

- Given files with a 250-character name, a Persian name and a name with no extension
- When My Cloud lists them
- Then each is shown whole or cut with its full name available, the Persian one right to left, and the one with no extension with the icon for *other*
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-14 · empty

- Given a connected person whose Saved Messages hold only text messages
- When My Cloud opens
- Then it says there are no files in Saved Messages yet, with no *Show more* and no sample files
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-15 · empty

- Given a connected person whose Saved Messages are empty
- When My Cloud opens
- Then it shows the same empty state
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-16 · cancel

- Given a connected person whose files are still loading
- When they choose *Lock*
- Then the reading stops, the list is gone, and My Cloud asks for the passphrase
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-17 · cancel

- Given a connected person looking at their files
- When they disconnect and confirm
- Then the list is gone and My Cloud shows its introduction
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-18 · a11y

- Given a person using the keyboard and a screen reader
- When they reach their files
- Then the list is labelled, each file reads its name, kind, size and date, *Show more* is reachable, and axe finds no violation
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-19 · a11y

- Given a person on a phone 360 pixels wide with long file names
- When My Cloud lists their files
- Then nothing scrolls sideways, every row keeps its icon, size and date, and axe finds no violation
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-20 · browser · read

- Given a person who connected My Cloud in one browser
- When they unlock it in another browser
- Then the same files are listed there
- Test: apps/web/e2e/my-cloud-files.spec.ts

## S699-21 · persistence · read

- Given a connected person whose files are listed
- When they reload and unlock again
- Then the same newest files are listed, and no file's name is in the page's localStorage, sessionStorage, IndexedDB or cookies
- Test: apps/web/e2e/my-cloud-files.spec.ts
