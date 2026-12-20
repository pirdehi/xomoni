# ADR-0069: My Cloud: Telegram's Saved Messages in the browser, behind two locks

- Status: Accepted
- Date: 2026-12-13

## Context

Every Telegram account has a private cloud: *Saved Messages*, a chat with oneself that keeps files of up to 2 GB (4 GB with Telegram Premium) for free. The founder wants that cloud inside Xomoni, as **My Cloud** under My brand (#696):

- the person sees their files, each with its name and an icon for its kind;
- they keep them in folders;
- a file opens once it is saved to a folder named `memori` on their computer;
- they upload from their computer and from Xomoni.

The founder also wants it to work from any browser where the person signs in to Xomoni, on a phone too, and without the extension.

Facts that shape the decision:

- **Only Telegram's main API reaches Saved Messages.** That API is MTProto, used with the person's own login. A bot can't read anyone's Saved Messages, and the Bot API downloads at most 20 MB.
- **A login is a session key that opens the whole account.** Whoever holds it reads every chat and can write as the person. It can't be hashed, because it has to be used again. It can only be encrypted.
- **Telegram's web clients run MTProto in the browser.** They connect over secure WebSockets to `*.web.telegram.org`. mtcute (`@mtcute/web`, MIT, TypeScript) does the same. With its WebAssembly crypto it adds about 310 KB gzipped to the page that loads it.
- **Telegram's API Terms of Service** require each app to use its own `api_id`, and forbid an app title that starts with "Telegram". Section 1.5 forbids using data from the API to train AI models.
- [ADR-0003](0003-no-credentials-no-evasion.md) and [ADR-0004](0004-x-data-stays-local.md) are about X. They keep X credentials and X content off our servers. Telegram needs the same care under its own decision, and this is it. Both ADRs stay as they are.

The founder approved the model below on 2026-12-13.

## Decision

1. **The browser talks to Telegram; Xomoni's servers never do.**
   - The My Cloud page (`/brand/cloud`) runs the Telegram client (mtcute) in the person's browser and connects straight to Telegram.
   - No Xomoni server, Supabase function or extension opens a Telegram connection.
   - Files travel only between the browser and Telegram. They never pass through Xomoni's servers.
2. **Only Saved Messages.** My Cloud's Telegram adapter (`modules/my-cloud/infrastructure`) is the only code that calls Telegram, and it offers nothing beyond these, all on the person's own chat (`inputPeerSelf`):
   - sign in by QR code, and send the cloud password (two-step verification) when Telegram asks for it;
   - list the files in Saved Messages, newest first, 50 at a time;
   - download one of those files;
   - upload a file to Saved Messages, and delete that same message when the upload was cancelled or stalled while Telegram was already creating it (#701);
   - read and write the folder index (item 6), and delete the index a new one replaces;
   - read given messages of Saved Messages, a folder's files;
   - log out.

   It never reads another chat, contacts or profile data, never sends to anyone else, and never joins anything. A unit test checks that the adapter names no other peer.
3. **Signing in.**
   - The person scans a QR code with Telegram on their phone.
   - If their account has a cloud password, they type it on the page. mtcute checks it with Telegram's SRP protocol, so only a proof travels, to Telegram alone. The password itself is not kept, logged or sent to Xomoni.
   - Xomoni never asks for the person's phone number in this version.
4. **Two locks on the session.**
   - **The person's lock (layer 1), in the browser.**
     - The person chooses a My Cloud passphrase of at least 8 characters.
     - WebCrypto derives a key from it with PBKDF2-SHA-256: 600,000 iterations and a random 16-byte salt.
     - The session is encrypted with AES-256-GCM, using a random 12-byte IV. The person's account id and the format version are bound in as additional data.
     - The passphrase and its key never leave the browser and are never stored.
   - **The server's lock (layer 2), on Xomoni's server.**
     - A Server Action encrypts the layer-1 result again with AES-256-GCM. The 32-byte key is `MY_CLOUD_SEAL_KEY`, a server-only variable that has a key version for rotation. The account id is bound in again.
     - The result is stored in `my_cloud_sessions`: one row per person, Row Level Security, owner only, and deleted with the account.
   - **Unlocking on any device.**
     - The signed-in owner asks the server, which removes its own lock and returns the layer-1 ciphertext.
     - The browser removes the person's lock with the passphrase.
     - The server allows at most 10 unlocks an hour per person.
   - **The session in use** lives only in the page's memory. It is never written to `localStorage`, IndexedDB, cookies or caches, and it goes when the page goes.
   - **What a breach gets.**
     - A leaked database gives ciphertext under two keys.
     - The server's key as well still leaves the person's passphrase to guess, at 600,000 PBKDF2 rounds a try.
     - Nobody at Xomoni can open anyone's Telegram.
   - **A forgotten passphrase loses nothing.** The files stay in Telegram. The person signs in again by QR, chooses a new passphrase, and the new session replaces the row.
5. **Disconnecting.**
   - *Disconnect* logs the session out of Telegram and deletes the row.
   - Ending the session from Telegram (Settings › Devices, where it shows as Xomoni) works too. The next unlock fails, the row is deleted, and the page offers to connect again.
   - *Delete my brand data* and account deletion remove the row.
6. **Folders live in Telegram** (detailed in #702).
   - The folder names, and which file is in which folder, are a small JSON file (`xomoni-my-cloud.json`, schema version 1) kept in the person's own Saved Messages, with a caption that says what it is.
   - Xomoni's server keeps none of it. A file in no folder is shown at the top level.
   - Version 1 is flat: folders hold files, not folders, and a file is in one folder at most. Limits: 500 folders, names of up to 100 characters, an index of up to 1 MiB.
   - **The index is read strictly** (`domain/folders.ts`):
     - a file of that name whose `app` and `version` aren't My Cloud's is never read, written over or deleted. Loading steps back past up to five such files to the newest index that is My Cloud's, so a forwarded file of that name can't hide the person's folders;
     - an index written by a newer Xomoni is never written over;
     - within an index of this version, a bad entry is left out and the rest kept.
   - **A change never undoes another device's.**
     - It reads the newest index, applies itself, and sends the result as a new index.
     - It then deletes the index it was made from, and only if that message still holds a file of that name.
     - A change applied twice changes nothing the second time.
   - Deleting a folder never deletes a file: its files go back to the top level.
   - **On the page**, a tab makes changes one at a time: each reads the newest index first, and the page shows the index it returned. The top level waits for the index, so a file in a folder never shows there first. A file uploaded into an open folder is moved into it once sent, and stays at the top level if that fails.
7. **Saving and opening.**
   - On Chromium browsers on a computer, the person picks a folder named `memori` once (File System Access API), anywhere they like. The site keeps only that folder's handle, in its own IndexedDB on that computer, and saves a file to `memori/<folder>/<name>`.
   - Elsewhere, on Safari, Firefox and phones, a file is saved as a normal download.
   - A web page can't start a program on the computer. *Open* therefore saves the file first and then:
     - shows it in a viewer in the page if the browser can (pictures, PDF, video, audio, plain text);
     - otherwise says where it was saved.
   - **A file's bytes are never shown as a page** (amended in #700). A `blob:` page opened in a tab, or in a frame as HTML, would run as xomoni.com, and an HTML or SVG file in Saved Messages could carry script. So:
     - the preview's type comes from the file's extension through one table (`domain/saving.ts`'s `previewOf`), never from the type Telegram reports;
     - an SVG is shown only as an `<img>`;
     - HTML and every text or code file are shown as plain text, at most the first 1 MiB;
     - a PDF is given `application/pdf`, whatever its bytes hold;
     - nothing opens in a new tab.
   - **Nothing in `memori` is overwritten or deleted.**
     - A file with the same name and size opens as it is, with nothing downloaded.
     - Another file with a taken name is saved as `name (2).ext`.
     - A partial file is removed when its download fails or is cancelled.
     - Names are made safe for every system, and bidirectional controls are removed.
   - Without a folder of its own, the browser saves a normal download of at most 512 MiB, gathered in memory.
   - A kind of file Chromium won't let a site create in a folder (Safe Browsing's dangerous types for the platform, such as `.ini` or `.dll` on Windows) is downloaded the same way, and the page says why (#731).
8. **Uploads** (detailed in #701).
   - The person chooses files or drops them on the page.
   - Refused before anything is sent:
     - an empty file;
     - a folder;
     - a file over 2 GB (4 GB with Premium), that is 4,000 (8,000) parts of 512 KiB.
   - A file goes to `'me'` only, as a document with Telegram's `force_file` flag. Telegram then never converts or recompresses it, and it keeps its name and its bytes.
   - Its name loses control, bidirectional and zero-width characters. A file named as the folder index (item 6) is sent as `xomoni-my-cloud (2).json`, so it can't take the index's place.
   - Files are sent one at a time, in parts of up to 512 KiB read from the disk as they go, with progress. No progress for 90 seconds counts as a broken connection.
   - Each file can be cancelled, and a cancelled upload leaves nothing in Saved Messages. A cancel or a stall that comes while Telegram is already creating the message deletes that message, and only that one, once it exists.
   - While the page is open, a drop that misses the list doesn't replace the page, and leaving during an upload asks to confirm.
9. **Telegram data stays between the browser and Telegram.**
   - File names, sizes, kinds and contents are not sent to Xomoni's servers, Supabase, analytics, error reporting or the CSP report.
   - They are never given to the brand AI (Telegram's Terms, section 1.5).
   - The server sees only the sealed session, the times it was saved and unlocked, and its key version.
10. **The browser policy opens for this page only.**
    - The site-wide Content-Security-Policy stays as it is.
    - `/brand/cloud` alone gets a policy with these additions:
      - `connect-src wss://*.web.telegram.org`;
      - `script-src 'wasm-unsafe-eval'`, which allows WebAssembly and still allows no JavaScript `eval`;
      - `blob:` in `img-src`, `media-src` and `frame-src`, for previews.
    - Trusted Types stay on.
11. **Xomoni's own Telegram app.**
    - The founder registers an app at my.telegram.org under the title "Xomoni".
    - The `api_id` and `api_hash` are `MY_CLOUD_TELEGRAM_API_ID` and `MY_CLOUD_TELEGRAM_API_HASH`. They name the app, not a person, and reach the browser as they do in every Telegram web client.
    - Without them, or without `MY_CLOUD_SEAL_KEY`, My Cloud says it isn't available yet.
    - The page says that My Cloud uses the Telegram API and that Xomoni isn't affiliated with Telegram.
12. **Tests use a fake Telegram.**
    - `XOMONI_E2E_FAKE_TELEGRAM=1` makes the page use an in-memory Telegram adapter, and never when `VERCEL_ENV` is `production`.
    - The real adapter is tried by hand with a test account before each release that changes it.
13. **Behind the switch.** My Cloud is behind `BRAND_BOOK` like the rest of the brand module.

## Consequences

- My Cloud works in any browser where the person signs in to Xomoni, with no extension. A new device needs the passphrase. A forgotten passphrase needs a QR sign-in.
- Xomoni stores one more secret per person, under two locks. `MY_CLOUD_SEAL_KEY` joins the server's secrets, with a key version for rotation.
- The My Cloud page carries a wider browser policy than the rest of the site, and about 310 KB more script, loaded only there.
- Telegram may flag accounts that use unofficial clients. My Cloud reads pages of 50 only as the person scrolls, and waits whenever Telegram asks it to (`FLOOD_WAIT`).
- Telegram can change its web transport. mtcute tracks it, and Dependabot brings updates.
- A web page can't open a file in its program on the computer, as the extension's `downloads.open` could. Opening means saving, then showing it in the browser when possible.
- Follow-up work:
  - My Cloud's milestone: connect and lock, files, saving and opening, uploads, folders;
  - the `memori` folder;
  - unlocking with a passkey (Face ID or Touch ID) in place of the passphrase.

## Alternatives considered

- **The server holds the session and talks to Telegram.** Rejected: to use the session the server must be able to unlock it, so one breach of the server opens every person's Telegram, however many layers there are. Files of up to 2 GB would also pass through Vercel functions, which aren't made for it.
- **Hashing the session twice.** Not possible: a hash can't be turned back into the key Telegram needs.
- **The extension holds the session** (first proposal). Rejected by the founder: My Cloud must work on phones and without the extension.
- **The session kept in the browser's storage.** Rejected: a second device would need a new sign-in, and anything on the page's origin could read it. The sealed copy on the server, opened by the passphrase, avoids both.
- **A Telegram bot.** It can't reach anyone's Saved Messages.
- **GramJS** (`telegram` on npm). It works in browsers but needs Node.js polyfills (`buffer`, `path`) and was last released in July 2026. mtcute is written in TypeScript, made for the browser and maintained.
