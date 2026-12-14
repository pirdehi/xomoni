---
task: 701
title: 'My Cloud: upload from the computer'
crud: create
---

# My Cloud: upload from the computer

The person sends files from their computer to their Saved Messages from inside Xomoni, as the founder asked (#701, [ADR-0069](../adr/0069-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md) §8). They can do it two ways:

- choose files with *Upload files*;
- drop files on the list.

**How a file is sent:**
- It goes straight from the browser to Telegram, as a file. Telegram never turns a picture into a compressed photo, and the file keeps its name and its bytes.
- Files go one at a time, each in parts of up to 512 KB, with its progress shown. Each can be cancelled.
- A sent file appears at the top of the list. Folders come with #702; from then on, a new file goes into the folder that is open.

**What is refused before a byte is sent:**
- an empty file;
- a file over 2 GB, or over 4 GB with Telegram Premium;
- a folder.

The data is the files the person sends to their Saved Messages: uploading creates them (`create`). Listing them is #699's, and opening them #700's.

The tests run against the local stack with the in-memory Telegram (`XOMONI_E2E_FAKE_TELEGRAM=1`):

- **What the fake received:** the fake keeps every file sent to it, and the tests read back its name, its type and its bytes.
- **Across a reload:** the test carries those files over, as Telegram's servers keep them.
- **Very large files:** a file over the limit is a sparse file on the test machine's disk. It takes no space, and the browser reads only its size.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-701
```

## S701-01 · happy · create

- Given a connected person with files listed
- When they choose *Upload files* and pick a 3 MB PDF from their computer
- Then the page shows how much is sent as it goes, the PDF reaches their Saved Messages as a file under its name and byte for byte, and it appears at the top of the list
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-02 · happy · create

- Given a connected person
- When they drop a picture and a text file on the list
- Then both are sent one after the other, each as a file under its name and byte for byte (the picture is not turned into a compressed photo), and both appear at the top, the last sent first
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-03 · happy · create

- Given a picture the person has just uploaded
- When they open it
- Then it is saved to `memori` and shown, and the saved file has the same bytes as the one they uploaded
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-04 · invalid · create

- Given an empty file and a text file chosen together
- When the person uploads them
- Then the empty file is refused before anything is sent, because Telegram keeps no empty file, and the text file is still sent
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-05 · invalid · create

- Given an account without Telegram Premium and a file of 2.1 GB
- When the person chooses it
- Then it is refused at once, before anything is sent, and the page says Telegram takes files of up to 2 GB, or 4 GB with Premium
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-06 · invalid · create

- Given an account with Telegram Premium and a file of 4.3 GB
- When the person chooses it
- Then it is refused at once, before anything is sent, and the page says Telegram takes files of up to 4 GB
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-07 · invalid · create

- Given a folder and a file dropped together
- When the drop lands on the list
- Then the folder is refused, the page says to choose the files inside it, and the file is still sent
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-08 · error · create

- Given a file being sent
- When Telegram can't be reached halfway through
- Then the page says the upload broke off and offers *Try again*, nothing appears in Saved Messages, and trying again sends the file whole
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-09 · error · create

- Given a file being sent
- When Telegram asks My Cloud to wait longer than a minute
- Then the page says how long to wait, the file is not sent, and it can be tried again later
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-10 · error · create

- Given a file being sent
- When the session is ended from Telegram (Settings › Devices)
- Then My Cloud says the connection ended and offers to connect again, as it does when listing, and nothing is sent
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-11 · error · create

- Given a file chosen for upload
- When it is deleted from the computer before it is sent
- Then the page says the browser couldn't read the file from the computer, nothing is sent, and the next file still goes
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-12 · security

- Given a person uploading files
- When every request the page sends to xomoni.com is recorded
- Then no file's name or bytes are in any of them
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-13 · security · create

- Given a file named with a hidden right-to-left override (U+202E) and a zero-width space between `photo` and `gpj.exe`, so that it reads as `photoexe.jpg`
- When the person uploads it
- Then it is sent as `photogpj.exe`, and the list and the upload show that name
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-14 · security · create

- Given a file named `xomoni-my-cloud.json`, the name of the index My Cloud keeps its folders in
- When the person uploads it
- Then it is sent as `xomoni-my-cloud (2).json` and listed, so it can't take the index's place
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-15 · security · create

- Given My Cloud locked, before the person enters their passphrase
- When a file is dropped on the page
- Then nothing is sent, the browser stays on the page, and no upload control shows
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-16 · empty · create

- Given a connected person whose Saved Messages hold no files
- When they look at My Cloud
- Then it offers *Upload files* and says files can be dropped there, and a file uploaded from there becomes the only one in the list
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-17 · empty

- Given a connected person
- When they drop text or a link from another page on the list, with no file in it
- Then nothing is sent, nothing changes, and the browser stays on the page
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-18 · cancel · create

- Given a file being sent and another waiting
- When the person chooses *Cancel* on the first
- Then it stops, nothing of it appears in Saved Messages, the list is as it was, and the waiting file is sent next
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-19 · cancel

- Given a person who chose *Upload files*
- When they close the file picker without choosing
- Then nothing is sent and nothing changes
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-20 · cancel

- Given a file being sent
- When the person tries to leave or reload the page, or follows a link to another page of Xomoni
- Then they are asked to confirm, and staying lets the upload finish
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-21 · a11y

- Given a person using only the keyboard
- When they reach *Upload files*, choose a file, follow its progress and cancel another
- Then each control is reached with Tab, the progress and each file's result are announced, the focus stays on the page, and axe finds no violation
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-22 · a11y

- Given a person on a phone 360 pixels wide
- When they upload two files
- Then *Upload files* and each file's progress and *Cancel* fit the screen with nothing cut off, and axe finds no violation
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-23 · browser · create

- Given a browser with no folder of its own (Safari, Firefox or a phone)
- When the person uploads a file
- Then it is sent the same way, since uploading needs no folder
- Test: apps/web/e2e/my-cloud-upload.spec.ts

## S701-24 · persistence · create

- Given a file the person uploaded
- When they reload the page and unlock My Cloud again
- Then the file is still at the top of the list under its name, as their Saved Messages keep it
- Test: apps/web/e2e/my-cloud-upload.spec.ts
