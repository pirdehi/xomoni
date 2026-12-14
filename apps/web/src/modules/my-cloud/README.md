# `modules/my-cloud`: My Cloud, the person's Telegram Saved Messages

**My Cloud** is the person's own cloud on Telegram, Saved Messages, inside Xomoni under _My brand_, at `/brand/cloud` (Phase 24). Its design is [ADR-0067](../../../../../docs/adr/0067-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md):

- **The browser talks to Telegram and Xomoni's servers never do.** The page runs mtcute in the person's browser, over secure WebSockets to `*.web.telegram.org`. Files travel only between the browser and Telegram.
- **Only Saved Messages.** The Telegram adapter acts only on the person's own chat (`'me'`). A unit test reads its source and fails on any other client method or chat.
- **Two locks.** The session is locked in the browser with a key from the person's passphrase. The server then seals it again with its own key. Nobody at Xomoni can open it, and the passphrase opens it on any device where the person signs in.

Connecting (#698), the list of files (#699), and saving to `memori` and opening (#700) are built. Uploads (#701), folders (#702) and passkeys (#703) follow. Nothing here touches X (ADR-0004, ADR-0006).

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
- **What isn't listed:** text messages, stickers, contacts, locations, polls and the rest, and My Cloud's own folder index (`xomoni-my-cloud.json`, #702).

**How the adapter reads.** It reads the history of `'me'` in pages of 100 messages, at most five a call, so a page of files may be short while more remain. Its cursor is a message id, so no file is read twice or skipped.

**When Telegram pushes back:**

- If Telegram asks it to wait a minute or less (`FLOOD_WAIT`), it waits once.
- If Telegram asks for longer, the page says how long and offers _Try again_ after it.
- A session ended from Telegram is forgotten as at unlock.

The list lives only in the page's state. No name, size or date is sent to Xomoni or kept in the browser's storage.

## Saving to memori and opening

A file opens once it is saved to a folder named `memori` on the person's computer (#700, ADR-0067 §7).

- **Chrome and Edge on a computer** have the File System Access API (`infrastructure/memori-folder.ts`). The person chooses a folder once, on their first _Open_: a folder named `memori` is used as it is, and inside any other, `memori` is found or made. The folder's handle is kept in this site's IndexedDB (`xomoni-my-cloud`, store `memori`), and only that. After a browser restart, the browser asks again for access, which only a click may start.
- **Saving.** _Open_ writes the file there as its bytes arrive from Telegram (`TelegramCloud.downloadFile`). The file appears only once it is complete: a failure or a cancel removes the partial file. A file already there with the same name and size opens at once, with nothing downloaded.
- **Showing.** The page then shows it in a viewer, when the browser can: a picture, a PDF, a video, a sound, or text. Otherwise it says where the file was saved, since a web page can't start a program on the computer.
- **Elsewhere** (Safari, Firefox, phones), _Open_ is a normal download built in memory, of at most 512 MiB (`DEVICE_DOWNLOAD_MAX`, `infrastructure/device-download.ts`).

Two rules hold (`domain/saving.ts`):

- **Nothing in `memori` is ever overwritten or deleted.** Another file with a taken name is saved as `name (2).ext`. A saved name is made safe for every system (`diskName`):
  - forbidden characters become `_`;
  - bidirectional and zero-width characters are removed, so `photo\u202egpj.exe` can't pass for a picture;
  - Windows device names get a leading `_`;
  - names are kept within 200 UTF-8 bytes.
- **A file's bytes are never shown as a page.** The preview's type comes from `previewOf`, by the extension alone, never from the type Telegram reports:
  - an SVG is shown only as a picture, where it can't run script;
  - HTML and every text or code file are shown as plain text, at most the first 1 MiB;
  - a PDF is given `application/pdf`, whatever its bytes hold.

  Object URLs are revoked when the viewer closes.

## The browser policy

The `/brand/cloud` page alone gets a wider Content-Security-Policy (`shared/config/security-headers.ts`, `MY_CLOUD_PATHS`). It adds:

- Telegram's WebSockets to `connect-src`;
- `'wasm-unsafe-eval'` for mtcute's WebAssembly crypto;
- `blob:` for previews.

Trusted Types stay on. A policy belongs to the document first loaded, so every link into My Cloud is a full page load (`brand/ui/place-link.tsx`).

mtcute (about 300 KB gzipped, and two 56 KB WebAssembly files) is imported only by `infrastructure/load-telegram.ts`, on that page, when the person connects or unlocks.

## Configuration

These variables are documented in `apps/web/.env.example`. Without them, the page says My Cloud isn't available yet.

| Variable                                                 | What                                                                                                                                                                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MY_CLOUD_TELEGRAM_API_ID`, `MY_CLOUD_TELEGRAM_API_HASH` | Xomoni's own Telegram app, from my.telegram.org, titled "Xomoni" (Telegram's terms forbid a title that starts with "Telegram"). They name the app, not a person, and reach the browser as in every Telegram web client.                           |
| `MY_CLOUD_SEAL_KEY`                                      | The server's lock: comma-separated `<version>:<base64 of 32 bytes>`, the first one current (`openssl rand -base64 32`). To rotate, put the new key first and keep the old one until no row names it. A malformed list makes My Cloud unavailable. |
| `XOMONI_E2E_FAKE_TELEGRAM`                               | `1` makes the page use the in-memory Telegram (`infrastructure/fake-telegram.ts`), never when `VERCEL_ENV` is `production`. Only in that mode, with no seal key set, the server uses a labelled public test key.                                  |

## Layers

| Layer             | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain/`         | The files, their kinds, fallback names and sizes, and the listing's failures (`files.ts`). Saving and showing (`saving.ts`): the name a file gets on disk, a second copy's name, how the browser may show a file and the type its bytes are given, the limits, and the failures. The envelope's format and the passphrase's rules (`envelope.ts`), the settings from the environment (`settings.ts`), the unlock limit (`limits.ts`). Pure.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `application/`    | The ports (`ports.ts`). The server's use cases for keeping, opening and forgetting an envelope (`session-vault.ts`). The browser's use cases for locking and saving, unlocking and resuming, and disconnecting, with every failure a named problem (`connect.ts`). Reading a page of files, past pages that hold none, with unknown errors as network failures (`files.ts`). Opening a file: the copy already in `memori`, else Telegram's bytes saved there, or a download where the browser keeps no folder, with every failure a named problem (`open-file.ts`).                                                                                                                                                                                                                                  |
| `infrastructure/` | The paging both Telegram adapters share, so the fake pages as the real one does (`files-paging.ts`). Telegram through mtcute (`mtcute-telegram.ts`), loaded lazily (`load-telegram.ts`). The fake Telegram (`fake-telegram.ts`), its controls for the end-to-end tests (`fake-control.ts`) and the valid sample files it serves (`fake-samples.ts`). The `memori` folder over the File System Access API, with only its handle kept in IndexedDB (`memori-folder.ts`), and the fake that hands over the browser's private file system in its place (`fake-memori-folder.ts`). A download gathered in memory for browsers without a folder (`device-download.ts`). The person's lock (`session-lock.ts`, WebCrypto). The server's lock (`seal.ts`, `node:crypto`). The rows (`supabase-sessions.ts`). |
| `server/`         | The settings (`config.ts`), the page's state (`page-state.ts`), the Server Actions' work (`vault.ts`) and the actions (`actions.ts`). Save and open answer the site's 404 while `BRAND_BOOK` is off; forget only needs a sign-in, so a person can always remove their data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `client/`         | The page's state machine (`my-cloud-machine.ts`, which never holds a secret), its hook (`use-my-cloud.ts`) and the browser's composition root (`services.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ui/`             | The page (`my-cloud.tsx`), the list of files with an icon per kind, _Show more_ and reading on scroll (`my-cloud-files.tsx`), the QR code drawn as React SVG elements from `uqr`'s matrix, never as HTML (`qr-code.tsx`), the viewer of an opened file, which shows it from a Blob typed by its name alone, an SVG only as an image and HTML as text (`file-viewer.tsx`), and the page's text (`my-cloud-content.ts`).                                                                                                                                                                                                                                                                                                                                                                               |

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

The end-to-end scenarios are [698](../../../../../docs/scenarios/698-my-cloud-connect.md) [699](../../../../../docs/scenarios/699-my-cloud-files.md) and [700](../../../../../docs/scenarios/700-my-cloud-memori.md), on the fake Telegram, whose Saved Messages each test fills itself. For #700 the fake hands over the browser's origin private file system as the folder the person chose (`infrastructure/fake-memori-folder.ts`), since no test can click the folder picker, and the tests read back what was written, byte for byte. The real adapter is tried by hand with a test account before each release that changes it.
