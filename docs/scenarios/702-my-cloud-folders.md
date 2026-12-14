---
task: 702
title: 'My Cloud: folders, kept in Telegram'
crud: create, read, update, delete
---

# My Cloud: folders, kept in Telegram

The person keeps their files in folders, as the founder asked (#702, [ADR-0069](../adr/0069-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md) §6).

**What the person can do:**
- make a folder, open it, rename it and delete it;
- move a file into a folder, or back to the top level, with *Move to*;
- upload while a folder is open: the new file goes into that folder.

A file is in one folder at most. A file in none is at the top level, and folders hold files, not folders.

**Where folders are kept:**
- **In the person's own Saved Messages.** The folders and which file is in which are one small file there, `xomoni-my-cloud.json`, with a caption that says what it is. Xomoni's server keeps none of it.
- **Never on top of someone else's change.** Each change reads the newest index first, so a change made on another device in the meantime is kept.
- **Deleting a folder never deletes a file.** Its files go back to the top level.

The data is the folders: making one creates it (`create`), opening one reads it (`read`), renaming it or moving a file updates it (`update`), and deleting one deletes it (`delete`).

The tests run against the local stack with the in-memory Telegram (`XOMONI_E2E_FAKE_TELEGRAM=1`):

- **What the fake holds:** the fake keeps the index like any other file in Saved Messages, and the tests read it back.
- **Across a reload, or into another browser:** the test carries the fake's Saved Messages over, as Telegram's servers keep them.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-702
```

## S702-01 · happy · create

- Given a connected person with files and no folder
- When they choose *New folder* and name it `Invoices`
- Then `Invoices` is shown above the files, and the index in their Saved Messages holds it
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-02 · happy · update

- Given a folder `Invoices` and two PDFs at the top level
- When the person moves each into `Invoices` with *Move to*
- Then the two PDFs leave the top level, `Invoices` says it holds two files, and the index says so too
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-03 · happy · read

- Given a folder that holds three files
- When the person opens it
- Then its three files are listed newest first, each with its name and icon, the way back to all files is shown, and *Open* works as at the top level
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-04 · happy · update

- Given a folder `Invoices` that holds files
- When the person renames it `Bills`
- Then it shows as `Bills` and still holds the same files
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-05 · happy · delete

- Given a folder that holds two files
- When the person deletes it, after the dialog says the files stay in their Saved Messages
- Then the folder is gone, its two files are back at the top level, and every file is still in Saved Messages
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-06 · happy · create

- Given a folder that is open
- When the person uploads a file
- Then the file is listed in that folder, not at the top level
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-07 · happy · update

- Given My Cloud open in two tabs
- When the person makes a folder in one tab and then, in the other, moves a file into a folder that tab already showed
- Then the index holds both changes, and after a reload both tabs show both
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-08 · invalid · create

- Given the *New folder* dialog
- When the person gives no name, or a name of only spaces and invisible characters
- Then *Create* says the folder needs a name, and nothing is written
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-09 · invalid · create

- Given a folder `Invoices`
- When the person makes another named `invoices`
- Then the page says a folder of that name already exists, and nothing is written
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-10 · invalid · update

- Given a folder
- When the person renames it with a name of 101 characters
- Then the page says a name can have up to 100 characters, and the folder keeps its name
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-11 · invalid · update

- Given an index written by a newer version of Xomoni
- When the person opens My Cloud
- Then the page says the folders were changed by a newer Xomoni and to reload the page, no folder control changes anything, and the index is left as it was
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-12 · error · update

- Given a file being moved into a folder
- When Telegram can't be reached
- Then the page says the move didn't happen and offers *Try again*, the file stays where it was, and trying again moves it
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-13 · error · read

- Given a connected person with folders
- When Telegram asks My Cloud to wait longer than a minute as the folders load
- Then the files are still listed, the folders say how long to wait and offer *Try again*, and trying again shows them
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-14 · error · delete

- Given a folder being deleted
- When the session is ended from Telegram (Settings › Devices)
- Then My Cloud says the connection ended and offers to connect again, and the index is as it was
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-15 · security · read

- Given a file in Saved Messages named `xomoni-my-cloud.json` that isn't My Cloud's (other JSON, or not JSON)
- When the person opens My Cloud and makes a folder
- Then the file is never read as folders, written over or deleted, and the new folder is kept in a new index
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-16 · security · read

- Given an index whose folder name holds markup with a script (`<img src=x onerror=…>`)
- When the person opens My Cloud
- Then the name is shown as plain text, and no script runs
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-17 · security

- Given a person making, renaming, opening and deleting folders and moving files
- When every request the page sends to xomoni.com is recorded
- Then no folder's name, no file's name and no message id is in any of them
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-18 · empty · read

- Given a connected person with no folder
- When they look at My Cloud
- Then it offers *New folder*, the files are listed as before, and no *Move to* shows until there is a folder
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-19 · empty · read

- Given an empty folder
- When the person opens it
- Then the page says the folder is empty and that files can be moved into it with *Move to* or uploaded while it is open
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-20 · cancel · create

- Given the *New folder* dialog with a name typed
- When the person closes it with *Cancel* or Escape
- Then no folder is made, nothing is written, and the focus returns to *New folder*
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-21 · cancel · delete

- Given the dialog that asks to delete a folder
- When the person chooses *Cancel*
- Then the folder and its files stay as they were
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-22 · a11y

- Given a person using only the keyboard
- When they make a folder, move a file into it with *Move to*, open it, rename it and delete it
- Then every control is reached with Tab and the arrow keys, each dialog takes and returns the focus, each change is announced, and axe finds no violation
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-23 · a11y

- Given a person on a phone 360 pixels wide
- When they open a folder and the *Move to* menu
- Then the folders, the files and the menu fit the screen and nothing scrolls sideways; a name too long for its row ends in an ellipsis, as a file's does, and shows whole in the menu and inside the folder; axe finds no violation
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-24 · browser · read

- Given folders made in one browser
- When the person unlocks My Cloud in another browser
- Then the same folders hold the same files there, as the index is in their Saved Messages
- Test: apps/web/e2e/my-cloud-folders.spec.ts

## S702-25 · persistence · read

- Given folders made and files moved
- When the person reloads the page and unlocks My Cloud again
- Then the folders and what each holds are as they left them
- Test: apps/web/e2e/my-cloud-folders.spec.ts
