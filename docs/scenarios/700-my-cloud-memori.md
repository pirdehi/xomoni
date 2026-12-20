---
task: 700
title: 'Cloud: save to memori and open'
crud: create, read
---

# Cloud: save to memori and open

A file in Cloud opens once it is saved to a folder named `memori` on the person's computer, as the founder asked (#700, [ADR-0069](../adr/0069-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md) §7).

**In Chrome or Edge on a computer:**
- The person chooses a folder once. A folder named `memori` is used as it is; inside any other, `memori` is found or made.
- The browser remembers the folder's handle, and only that.
- *Open* writes the file there as its bytes arrive from Telegram, then shows it in the page if the browser can: a picture, a PDF, a video, a sound, or text. A kind the browser can't show stays saved, and the page says where.
- A file already in `memori` with the same name and size opens at once, with nothing downloaded.

**Elsewhere** (Safari, Firefox, phones), *Open* is a normal download, of up to 512 MB. So is a kind of file Chrome won't let a site put in a folder, such as `.ini` or `.dll` on Windows (#731).

**What Cloud never does:**
- It never overwrites or deletes anything in `memori`. Another file with a taken name is saved as `name (2).ext`.
- It never shows a file's bytes as a page. The type comes from the file's extension: an HTML file is shown as text, and an SVG only as a picture.

The data is the files saved on the person's computer: saving creates them (`create`) and opening reads them back (`read`).

The tests run against the local stack with the in-memory Telegram (`XOMONI_E2E_FAKE_TELEGRAM=1`). In place of the folder picker, which no test can click, the fake hands over the browser's own private folder (the origin private file system) as the folder the person chose. The tests then read back what was written there, byte for byte. A browser without a folder of its own is the same fake with the folder API turned off, and its download is read from Playwright's `download` event.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-700
```

## S700-01 · happy · create

- Given a connected person in Chrome on a computer who never chose a folder
- When they open a PDF and choose a folder
- Then `memori` is made inside it, the PDF is saved there byte for byte under its name, and the page shows the PDF
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-02 · happy · read

- Given a file already saved to `memori`
- When the person opens it again
- Then it shows at once, from the copy in `memori`, and nothing is downloaded from Telegram
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-03 · happy

- Given a picture, a video, a sound file and a text file
- When the person opens each
- Then the picture shows as a picture, the video and the sound with their controls, and the text as plain text
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-04 · happy · create

- Given a ZIP archive, which the browser can't show
- When the person opens it
- Then it is saved to `memori`, and the page says it was saved there and that they can open it from that folder
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-05 · happy

- Given a person who chooses a folder that is itself named `memori`
- When a file is saved
- Then it goes straight into that folder, with no `memori` inside `memori`
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-06 · invalid · create

- Given files named with characters no system allows in a name (`a/b:c?.txt`), a Windows device name (`CON.txt`) and a hidden right-to-left override (U+202E) between `photo` and `gpj.exe`, which makes the name read as `photoexe.jpg`
- When the person opens them
- Then each is saved under a safe name (`a_b_c_.txt`, `_CON.txt`, `photogpj.exe`), while the list still shows the names as Telegram has them
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-07 · invalid · create

- Given `report.pdf` already in `memori` that isn't this file (another size)
- When the person opens this `report.pdf`
- Then it is saved as `report (2).pdf`, and the first `report.pdf` is left exactly as it was
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-08 · invalid

- Given a browser with no folder of its own and a file over 512 MB
- When the person opens it
- Then the page says it is too large for this browser and to use Chrome or Edge on a computer, and nothing downloads
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-09 · error · create

- Given a connected person opening a file
- When Telegram can't be reached halfway through
- Then the page says the download broke off and offers *Try again*, no partial file is left in `memori`, and trying again saves it whole
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-10 · error

- Given a connected person opening a file
- When Telegram asks Cloud to wait longer than a minute
- Then the page says how long, and nothing is left in `memori`
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-11 · error

- Given a file deleted from Saved Messages after it was listed
- When the person opens it
- Then the page says the file is no longer in their Saved Messages
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-12 · error

- Given a person whose browser no longer has access to their `memori` folder
- When they open a file and refuse access
- Then the page says Cloud can't save without the folder and offers to choose one again, and nothing is saved
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-13 · security

- Given a person saving and opening files
- When every request the page sends to xomoni.com is recorded
- Then no file's name or bytes are in any of them
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-14 · security · read

- Given an HTML file and an SVG file, each with a script that would mark the page if it ran
- When the person opens them
- Then the HTML file is shown as its text and the SVG as a picture, and no script runs
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-15 · security

- Given a person who has chosen a folder and saved files
- When the site's storage in the browser is read
- Then it holds the folder's handle and nothing else of Cloud: no file's name or bytes, and no session
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-16 · empty

- Given a connected person in Chrome on a computer who never chose a folder
- When they look at Cloud
- Then it says where files will be saved and that a folder is chosen on the first *Open*, with no folder named yet
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-17 · empty

- Given an empty file, of 0 bytes
- When the person opens it
- Then it is saved as an empty file, and the page says the file is empty
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-18 · cancel · create

- Given a file being saved
- When the person chooses *Cancel*
- Then the download stops, no partial file is left in `memori`, and the file's row is as it was
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-19 · cancel

- Given a person asked to choose a folder
- When they close the picker without choosing
- Then nothing is saved, and the page says a folder is needed to open files
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-20 · a11y

- Given a person using only the keyboard
- When they open a file, follow its progress and close the preview
- Then the progress is announced, the preview takes the focus and closes with Escape, the focus returns to the file's *Open*, and axe finds no violation
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-21 · a11y

- Given a person on a phone 360 pixels wide
- When they open a picture and a PDF
- Then each preview fits the screen with nothing cut off, and axe finds no violation
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-22 · browser · create

- Given a browser with no folder of its own (Safari, Firefox or a phone)
- When the person opens a picture
- Then it downloads as a normal download under its safe name, byte for byte, and the page still shows it
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-23 · persistence · read

- Given a person who saved files to `memori` and then closed the browser
- When they come back, unlock Cloud and open one of those files, allowing access to the folder if the browser asks
- Then the same folder is used, and the file opens from the saved copy with nothing downloaded
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-24 · happy

- Given a person whose files go to a `memori` folder
- When they choose *Change folder* and pick another
- Then the next file is saved to the new folder's `memori`, and nothing in the first folder changes
- Test: apps/web/e2e/my-cloud-memori.spec.ts

## S700-25 · browser · create

- Given Chrome refusing to let a site put a `.ini` file in a folder, as it does on Windows (#731)
- When the person opens `settings.ini`
- Then it is downloaded instead, byte for byte under its name, and the page says why and shows it as text
- Test: apps/web/e2e/my-cloud-memori.spec.ts
