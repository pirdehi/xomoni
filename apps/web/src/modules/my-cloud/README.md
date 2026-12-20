# `modules/my-cloud`: Cloud, the person's Telegram Saved Messages

**Cloud** is the person's own cloud on Telegram, Saved Messages, inside Xomoni under _My brand_, at `/brand/cloud` (Phase 24). Its design is [ADR-0069](../../../../../docs/adr/0069-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md):

- **The browser talks to Telegram and Xomoni's servers never do.** The page runs mtcute in the person's browser, over secure WebSockets to `*.web.telegram.org`. Files travel only between the browser and Telegram.
- **Only Saved Messages.** The Telegram adapter acts only on the person's own chat (`'me'`). A unit test reads its source and fails on any other client method or chat.
- **Two locks.** The session is locked in the browser with a key from the person's passphrase. The server then seals it again with its own key. Nobody at Xomoni can open it, and the passphrase opens it on any device where the person signs in.

Connecting (#698), the list of files (#699), saving to `memori` and opening (#700), uploads (#701) and folders (#702) are built. Passkeys (#703) follow. Nothing here touches X (ADR-0004, ADR-0006).

## Connecting, locking and unlocking

1. **Connect.** The person scans a QR code with Telegram on their phone (`TelegramConnector.signInWithQr`). They type their cloud password if Telegram asks; mtcute proves it to Telegram with SRP, and it is kept nowhere.
2. **Lock (layer 1).** They choose a passphrase of 8 to 256 characters, counted as they see them. `infrastructure/session-lock.ts` derives a key with PBKDF2-SHA-256 (600,000 rounds, a random 16-byte salt) and encrypts the session with AES-256-GCM (a random 12-byte IV), with the account id and the format version bound in (`domain/envelope.ts`). The result is a small JSON envelope.
3. **Seal (layer 2).** `saveMyCloudSession(envelope)` checks the envelope's exact shape and seals it with AES-256-GCM under `MY_CLOUD_SEAL_KEY` (`infrastructure/seal.ts`, the account id bound in again). It then stores it in `my_cloud_sessions` with its key version.
4. **Unlock.** On reload or another device, `openMyCloudSession()` counts one unlock (`my_cloud_take_unlock()`, ten an hour), opens the server's seal and returns the envelope. The browser opens it with the passphrase and resumes the session.
5. **Lock** closes the connection in this browser. **Disconnect** logs the session out at Telegram and deletes the row (`forgetMyCloudSession()`). A session ended from Telegram's _Devices_ is noticed at the next unlock: the row is deleted and the page offers to connect again. _Delete my brand data_ deletes the row too.

The session and the passphrase live only in the page's memory. They are never written to `localStorage`, `sessionStorage`, IndexedDB or cookies, and never logged. mtcute runs on a `MemoryStorage`, because its web default is IndexedDB. The connection closes on `pagehide`.

## The files

Once connected, the page lists the files in Saved Messages (#699): newest first, 50 a page (`FILES_PER_PAGE`), more as the person scrolls or chooses _Show more_.

- **Each row** shows the name, an icon for its kind, the size and the date (`domain/files.ts`).
- **The kind** comes from Telegram's media type first, then the extension, then the MIME type: picture, video, audio, PDF, document, spreadsheet, presentation, archive, code, text or other.
- **A file Telegram gives no name**, such as a photo or a voice message, is named by its kind and the time it was sent.
- **What isn't listed:** text messages, stickers, contacts, locations, polls and the rest, and Cloud's own folder index (`xomoni-my-cloud.json`, #702).

**How the adapter reads.** It reads the history of `'me'` in pages of 100 messages, at most five a call, so a page of files may be short while more remain. Its cursor is a message id, so no file is read twice or skipped.

**When Telegram pushes back:**

- If Telegram asks it to wait a minute or less (`FLOOD_WAIT`), it waits once.
- If Telegram asks for longer, the page says how long and offers _Try again_ after it.
- A session ended from Telegram is forgotten as at unlock.

The list lives only in the page's state. No name, size or date is sent to Xomoni or kept in the browser's storage.

## Saving to memori and opening

A file opens once it is saved to a folder named `memori` on the person's computer (#700, ADR-0069 §7).

- **Chrome and Edge on a computer** have the File System Access API (`infrastructure/memori-folder.ts`). The person chooses a folder once, on their first _Open_: a folder named `memori` is used as it is, and inside any other, `memori` is found or made. The folder's handle is kept in this site's IndexedDB (`xomoni-my-cloud`, store `memori`), and only that. After a browser restart, the browser asks again for access, which only a click may start.
- **Saving.** _Open_ writes the file there as its bytes arrive from Telegram (`TelegramCloud.downloadFile`). The file appears only once it is complete: a failure or a cancel removes the partial file. A file already there with the same name and size opens at once, with nothing downloaded.
- **Showing.** The page then shows it in a viewer, when the browser can: a picture, a PDF, a video, a sound, or text. Otherwise it says where the file was saved, since a web page can't start a program on the computer.
- **Elsewhere** (Safari, Firefox, phones), _Open_ is a normal download built in memory, of at most 512 MiB (`DEVICE_DOWNLOAD_MAX`, `infrastructure/device-download.ts`).
- **A kind Chrome won't put in a folder.** Chromium refuses to create some types in a folder for a site: the types Safe Browsing rates dangerous on the platform, such as `.ini` and `.dll` on Windows. `getFileHandle` then throws a `TypeError`, which is `name-refused`. _Open_ then downloads the file the same way, up to 512 MiB, and says why (#731).

Two rules hold (`domain/saving.ts`):

- **Nothing in `memori` is ever overwritten or deleted.** Another file with a taken name is saved as `name (2).ext`. A saved name is made safe for every system (`diskName`):
  - forbidden characters become `_`;
  - the characters that hide in a name are removed (`domain/names.ts`): bidirectional, zero-width and other format characters, and line separators, so `photo\u202egpj.exe` can't pass for a picture. Chromium refuses even the joiners that rule keeps, so on disk a Persian half-space becomes an ordinary space and a zero-width joiner is removed;
  - Windows device names get a leading `_`;
  - an extension Chromium refuses to write on every platform (`.lnk`, `.scf`, `.url`, a CLSID) gets a trailing `_`;
  - names are kept within 200 UTF-8 bytes.
- **A file's bytes are never shown as a page.** The preview's type comes from `previewOf`, by the extension alone, never from the type Telegram reports:
  - an SVG is shown only as a picture, where it can't run script;
  - HTML and every text or code file are shown as plain text, at most the first 1 MiB;
  - a PDF is given `application/pdf`, whatever its bytes hold.

  Object URLs are revoked when the viewer closes.

## Uploading

The person sends files from their computer to Saved Messages (#701, ADR-0069 §8). They choose them with _Upload files_ or drop them on the list.

- **Refused before a byte is sent** (`domain/upload.ts`, `uploadProblem`): an empty file, which Telegram doesn't keep, and a file over Telegram's limit. The limit is 4,000 parts of 512 KiB, 2,097,152,000 bytes, or twice that with Telegram Premium (`uploadMaxBytes`); the account's Premium is read from Telegram once it is unlocked. A dropped folder is refused too.
- **Sent as a file.** `TelegramCloud.uploadFile` sends to `'me'` only, as a document with Telegram's `force_file` flag, so a picture or a video is never turned into a compressed photo or video and keeps its bytes and its name. The browser reads the file from the disk part by part as it is sent, never whole into memory.
- **The name it is sent under** (`uploadName`): its own, without control characters or the characters that hide in a name (`domain/names.ts`), but for a zero-width non-joiner or joiner between two characters beyond ASCII, which Persian (its half-space), Arabic, the Indic scripts and emoji need; trimmed, at most 255 characters with the extension kept. A file named as Cloud's folder index (`xomoni-my-cloud.json`), which the list never shows, is sent as `xomoni-my-cloud (2).json`.
- **One file at a time.** Each shows its progress and can be cancelled; a cancelled upload leaves nothing in Saved Messages. The adapter uploads the parts, then sends one message to `'me'`. If a cancel or a stall comes while Telegram is already creating that message, the adapter deletes it once it exists (`deleteMessagesById('me', [id])`). The allowlist permits only this delete and that of a folder index replaced (#702). An upload with no progress for 90 seconds (`UPLOAD_STALL_MS`) counts as a broken connection. A failure says why (Telegram unreachable, a wait it asks for, the session ended, the file refused by Telegram, or the file no longer readable on the computer) and offers _Try again_ where it can help. A sent file appears at the top of the list.
- **The page stays.** While Cloud is open, a drop that misses the list does nothing, instead of the browser opening the file in place of the page. While files are being sent or wait, leaving asks first. On a reload, a close or a typed address, the browser asks. On a link to another page of Xomoni, which Next.js follows without reloading the page, the page asks itself (`window.confirm`, its words in `my-cloud-content.ts`). A link opened in a new tab, or a download, asks nothing. The browser's Back and Forward buttons can't be asked about.

Like the list, the uploads' names, sizes and bytes stay between the browser and Telegram: nothing of them reaches Xomoni or the browser's storage.

## Folders

The person keeps files in folders (#702, ADR-0069 §6). The folders, and which file is in which, are one JSON file in their own Saved Messages: `xomoni-my-cloud.json`, with a caption that says what it is and names the file. Xomoni's server keeps none of it.

- **The format** (`domain/folders.ts`): `{ "app": "xomoni-my-cloud", "version": 1, "folders": [{ "id", "name", "files": [message ids] }] }`. Version 1 is flat: folders hold files, not folders. A file is in one folder at most; a file in none is at the top level. Limits: 500 folders (`FOLDERS_MAX`), names of up to 100 characters (`FOLDER_NAME_MAX`), an index of up to 1 MiB (`FOLDER_INDEX_MAX_BYTES`).
- **Read strictly** (`readFolderIndex`).
  - A file of that name whose `app` and `version` aren't Cloud's is `foreign`: never read as folders, written over or deleted. Loading steps back past up to five of them (`loadFolderIndex(before)`) to the newest index that is Cloud's, so a forwarded file of that name can't hide the person's folders. Changes are kept in a new index.
  - An index of a later version is `newer`: its folders aren't shown, nothing is written, and the page asks to reload.
  - Within an index of this version, a bad entry is left out and the rest kept.
- **Folder names** (`folderName`): NFC; a tab, a line or page break, or a line or paragraph separator becomes a space, before the rest is cleaned; without control or hidden characters (`domain/names.ts`, so a Persian half-space stays); every run of spaces one space. Another folder's name in another case is taken.
- **A change** (`applyFolderChange`) never undoes another device's.
  - It reads the newest index (`TelegramCloud.loadFolderIndex`), applies itself, and sends the result as a new index (`saveFolderIndex`).
  - It then deletes the index it was made from, and only a message that still holds a file of that name.
  - A change applied twice, after an answer that was lost, changes nothing the second time.
- **Deleting a folder never deletes a file:** its files go back to the top level.
- **A folder's files** are read by their message ids (`filesById`), newest first. The top level hides the files that are in folders.
- **On the page** (`ui/my-cloud-folders.tsx`, `client/use-my-cloud.ts`):
  - At the top level, _Folders_ sits above the files: a row per folder with its icon, its name as plain text and how many files it holds, sorted by name in the person's language (numbers as numbers). A row opens on a click or Enter; its menu has _Rename_ and _Delete_. A name too long for its row ends in an ellipsis, as a file's does, and shows whole in _Move to_ and inside the folder.
  - _New folder_ and _Rename_ check the name as it is typed (`folderNameProblem`); an empty name is said once the person tries. _Delete_ asks first, saying the files stay in Saved Messages and go back to the top level. Each dialog gives the focus back to what opened it, or to _New folder_ after a delete.
  - The top level waits for the folders before it lists the files, so a file in a folder never shows there and goes. When a page shows fewer than 10 files at the top level and more follow, the next is read on its own, at most 5 in a row (`FEW_FILES_SHOWN`, `AUTO_READS_MAX`).
  - Inside a folder, _All files_ (a breadcrumb) goes back, and the focus goes to the folder's name. Its files are read by id, 50 at a time (`FILES_PER_PAGE`), newest first (`readFolderFiles`). A file uploaded while it is open is moved into it once sent; if that move fails, the file stays at the top level and its upload line says so.
  - _Move to_, on each file, lists the folders it isn't in and, for a file in a folder, _No folder (top level)_. It isn't shown while there is no folder to move to.
  - Changes go one at a time (`changeFolders`). Each reads the newest index first, and the page then shows the index the change returned, with any change made on another device. Each is said in a polite live region. A refusal says why. A failure leaves the folders as they were and offers _Try again_, after Telegram's wait for a flood; it sends the same change, so a folder made twice is one. A session ended from Telegram goes back to the introduction, as the list does.
  - Folders that can't be read leave every file listed, with the reason and _Try again_. An index of a newer Xomoni shows a note to reload, and _New folder_ and _Move to_ do nothing.
- **In Telegram** (`infrastructure/mtcute-telegram.ts`):
  - the index is found by Telegram's search of `'me'` alone, for documents of that exact name, newest first, or below a given message (`offsetId`) to step back. The adapter checks that each result is of the person's own chat, as mtcute's search doesn't, and below that message;
  - a `before` that is no message id finds none and asks Telegram nothing, as an offset of 0 would search from the newest;
  - an index over 1 MiB, or not UTF-8, is never read;
  - a change is sent as a new document: `application/json`, with `force_file` and the caption, which holds the file's name so that a text search finds the index even if Telegram doesn't search document names;
  - the index it replaces is read again from `'me'` before it is deleted, as Telegram's delete names no chat;
  - Telegram's search may not show a message sent a moment ago, so a connection keeps the index it sent last, for a load of the newest and for one stepping back past a newer file, until the search shows a newer one.

## The browser policy

The `/brand/cloud` page alone gets a wider Content-Security-Policy (`shared/config/security-headers.ts`, `MY_CLOUD_PATHS`). It adds:

- Telegram's WebSockets to `connect-src`;
- `'wasm-unsafe-eval'` for mtcute's WebAssembly crypto;
- `blob:` for previews.

Trusted Types stay on. A policy belongs to the document first loaded, so every link into Cloud is a full page load (`brand/ui/place-link.tsx`).

mtcute (about 300 KB gzipped, and two 56 KB WebAssembly files) is imported only by `infrastructure/load-telegram.ts`, on that page, when the person connects or unlocks.

## Configuration

These variables are documented in `apps/web/.env.example`. Without them, the page says Cloud isn't available yet.

| Variable                                                 | What                                                                                                                                                                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MY_CLOUD_TELEGRAM_API_ID`, `MY_CLOUD_TELEGRAM_API_HASH` | Xomoni's own Telegram app, from my.telegram.org, titled "Xomoni" (Telegram's terms forbid a title that starts with "Telegram"). They name the app, not a person, and reach the browser as in every Telegram web client.                           |
| `MY_CLOUD_SEAL_KEY`                                      | The server's lock: comma-separated `<version>:<base64 of 32 bytes>`, the first one current (`openssl rand -base64 32`). To rotate, put the new key first and keep the old one until no row names it. A malformed list makes Cloud unavailable. |
| `XOMONI_E2E_FAKE_TELEGRAM`                               | `1` makes the page use the in-memory Telegram (`infrastructure/fake-telegram.ts`), never when `VERCEL_ENV` is `production`. Only in that mode, with no seal key set, the server uses a labelled public test key.                                  |

## Layers

| Layer             | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain/`         | The files, their kinds, fallback names and sizes, and the listing's failures (`files.ts`). Uploading (`upload.ts`): Telegram's limits, the checks made before sending, the name a file is sent under, and the failures. The one rule for the characters that hide in a name, for both the name a file is sent under and the one it is saved under (`names.ts`). Saving and showing (`saving.ts`): the name a file gets on disk, a second copy's name, how the browser may show a file and the type its bytes are given, the limits, and the failures. The envelope's format and the passphrase's rules (`envelope.ts`), the settings from the environment (`settings.ts`), the unlock limit (`limits.ts`). Pure.                                                                                     |
| `application/`    | The ports (`ports.ts`). The server's use cases for keeping, opening and forgetting an envelope (`session-vault.ts`). The browser's use cases for locking and saving, unlocking and resuming, and disconnecting, with every failure a named problem (`connect.ts`). Reading a page of files, past pages that hold none, with unknown errors as network failures (`files.ts`). Opening a file: the copy already in `memori`, else Telegram's bytes saved there, or a download where the browser keeps no folder, with every failure a named problem (`open-file.ts`). Sending one file: refused before a byte is sent, or sent under `uploadName`'s name, with every end a named result (`upload.ts`).                                                                                                 |
| `infrastructure/` | The paging both Telegram adapters share, so the fake pages as the real one does (`files-paging.ts`). Telegram through mtcute (`mtcute-telegram.ts`), loaded lazily (`load-telegram.ts`). The fake Telegram (`fake-telegram.ts`), its controls for the end-to-end tests (`fake-control.ts`) and the valid sample files it serves (`fake-samples.ts`). The `memori` folder over the File System Access API, with only its handle kept in IndexedDB (`memori-folder.ts`), and the fake that hands over the browser's private file system in its place (`fake-memori-folder.ts`). A download gathered in memory for browsers without a folder (`device-download.ts`). The person's lock (`session-lock.ts`, WebCrypto). The server's lock (`seal.ts`, `node:crypto`). The rows (`supabase-sessions.ts`). |
| `server/`         | The settings (`config.ts`), the page's state (`page-state.ts`), the Server Actions' work (`vault.ts`) and the actions (`actions.ts`). Save and open answer the site's 404 while `BRAND_BOOK` is off; forget only needs a sign-in, so a person can always remove their data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `client/`         | The page's state machine (`my-cloud-machine.ts`, which never holds a secret, nor an uploaded file's bytes), its hook (`use-my-cloud.ts`: the uploads' line, one file at a time, and the account's Premium read once after unlocking) and the browser's composition root (`services.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ui/`             | The page (`my-cloud.tsx`), the list of files with an icon per kind, _Show more_ and reading on scroll (`my-cloud-files.tsx`), the QR code drawn as React SVG elements from `uqr`'s matrix, never as HTML (`qr-code.tsx`), the viewer of an opened file, which shows it from a Blob typed by its name alone, an SVG only as an image and HTML as text (`file-viewer.tsx`), _Upload files_, the list as a place to drop files on, the files on their way and the window's stop for a drop that misses, and the question before leaving while files are on their way (`my-cloud-uploads.tsx`), Telegram's wait before _Try again_ (`use-waited.ts`), and the page's text (`my-cloud-content.ts`).                                                                                                                                                                     |

## Tests

Every file has unit tests:

- the envelope's parser against every malformed shape;
- both locks against a wrong passphrase, another account, a tampered byte and an unknown key version;
- the adapter's allowlist;
- the Server Actions' every answer;
- the state machine's every step.

The database's rules are proven in `supabase/tests/database/my_cloud.test.sql`:

- owner only;
- no client access to the unlock count;
- ten unlocks an hour;
- deleted with the brand data.

The end-to-end scenarios are [698](../../../../../docs/scenarios/698-my-cloud-connect.md), [699](../../../../../docs/scenarios/699-my-cloud-files.md), [700](../../../../../docs/scenarios/700-my-cloud-memori.md), [701](../../../../../docs/scenarios/701-my-cloud-upload.md) and [702](../../../../../docs/scenarios/702-my-cloud-folders.md), on the fake Telegram, whose Saved Messages each test fills itself. For #701 the fake keeps what it receives, and the tests read it back byte for byte; a file over Telegram's limit is a sparse file, of which the browser reads only the size. For #702 the fake keeps the folder index as an ordinary message of Saved Messages. After every change it sets `savedNow`, Saved Messages with their ids, which a test gives back as `savedMessages` to reload the page or open it in another browser. For #700 the fake hands over the browser's origin private file system as the folder the person chose (`infrastructure/fake-memori-folder.ts`), since no test can click the folder picker, and the tests read back what was written, byte for byte. The real adapter is tried by hand with a test account before each release that changes it.
