# `modules/my-cloud`: My Cloud, the person's Telegram Saved Messages

**My Cloud** is the person's own cloud on Telegram, Saved Messages, inside Xomoni under *My brand*, at `/brand/cloud` (Phase 24). Its design is [ADR-0067](../../../../../docs/adr/0067-my-cloud-telegram-saved-messages-in-the-browser-behind-two-locks.md):

- **The browser talks to Telegram and Xomoni's servers never do.** The page runs mtcute in the person's browser, over secure WebSockets to `*.web.telegram.org`. Files travel only between the browser and Telegram.
- **Only Saved Messages.** The Telegram adapter acts only on the person's own chat (`'me'`). A unit test reads its source and fails on any other client method or chat.
- **Two locks.** The session is locked in the browser with a key from the person's passphrase. The server then seals it again with its own key. Nobody at Xomoni can open it, and the passphrase opens it on any device where the person signs in.

Connecting (#698) is built. The files (#699), saving to `memori` and opening (#700), uploads (#701), folders (#702) and passkeys (#703) follow. Nothing here touches X (ADR-0004, ADR-0006).

## Connecting, locking and unlocking

1. **Connect.** The person scans a QR code with Telegram on their phone (`TelegramConnector.signInWithQr`). They type their cloud password if Telegram asks; mtcute proves it to Telegram with SRP, and it is kept nowhere.
2. **Lock (layer 1).** They choose a passphrase of 8 to 256 characters, counted as they see them. `infrastructure/session-lock.ts` derives a key with PBKDF2-SHA-256 (600,000 rounds, a random 16-byte salt) and encrypts the session with AES-256-GCM (a random 12-byte IV), with the account id and the format version bound in (`domain/envelope.ts`). The result is a small JSON envelope.
3. **Seal (layer 2).** `saveMyCloudSession(envelope)` checks the envelope's exact shape and seals it with AES-256-GCM under `MY_CLOUD_SEAL_KEY` (`infrastructure/seal.ts`, the account id bound in again). It then stores it in `my_cloud_sessions` with its key version.
4. **Unlock.** On reload or another device, `openMyCloudSession()` counts one unlock (`my_cloud_take_unlock()`, ten an hour), opens the server's seal and returns the envelope. The browser opens it with the passphrase and resumes the session.
5. **Lock** closes the connection in this browser. **Disconnect** logs the session out at Telegram and deletes the row (`forgetMyCloudSession()`). A session ended from Telegram's *Devices* is noticed at the next unlock: the row is deleted and the page offers to connect again. *Delete my brand data* deletes the row too.

The session and the passphrase live only in the page's memory. They are never written to `localStorage`, `sessionStorage`, IndexedDB or cookies, and never logged. mtcute runs on a `MemoryStorage`, because its web default is IndexedDB. The connection closes on `pagehide`.

## The browser policy

The `/brand/cloud` page alone gets a wider Content-Security-Policy (`shared/config/security-headers.ts`, `MY_CLOUD_PATHS`). It adds:

- Telegram's WebSockets to `connect-src`;
- `'wasm-unsafe-eval'` for mtcute's WebAssembly crypto;
- `blob:` for previews.

Trusted Types stay on. A policy belongs to the document first loaded, so every link into My Cloud is a full page load (`brand/ui/place-link.tsx`).

mtcute (about 300 KB gzipped, and two 56 KB WebAssembly files) is imported only by `infrastructure/load-telegram.ts`, on that page, when the person connects or unlocks.

## Configuration

These variables are documented in `apps/web/.env.example`. Without them, the page says My Cloud isn't available yet.

| Variable | What |
| --- | --- |
| `MY_CLOUD_TELEGRAM_API_ID`, `MY_CLOUD_TELEGRAM_API_HASH` | Xomoni's own Telegram app, from my.telegram.org, titled "Xomoni" (Telegram's terms forbid a title that starts with "Telegram"). They name the app, not a person, and reach the browser as in every Telegram web client. |
| `MY_CLOUD_SEAL_KEY` | The server's lock: comma-separated `<version>:<base64 of 32 bytes>`, the first one current (`openssl rand -base64 32`). To rotate, put the new key first and keep the old one until no row names it. A malformed list makes My Cloud unavailable. |
| `XOMONI_E2E_FAKE_TELEGRAM` | `1` makes the page use the in-memory Telegram (`infrastructure/fake-telegram.ts`), never when `VERCEL_ENV` is `production`. Only in that mode, with no seal key set, the server uses a labelled public test key. |

## Layers

| Layer | What |
| --- | --- |
| `domain/` | The envelope's format and the passphrase's rules (`envelope.ts`), the settings from the environment (`settings.ts`), the unlock limit (`limits.ts`). Pure. |
| `application/` | The ports (`ports.ts`). The server's use cases for keeping, opening and forgetting an envelope (`session-vault.ts`). The browser's use cases for locking and saving, unlocking and resuming, and disconnecting, with every failure a named problem (`connect.ts`). |
| `infrastructure/` | Telegram through mtcute (`mtcute-telegram.ts`), loaded lazily (`load-telegram.ts`). The fake Telegram (`fake-telegram.ts`). The person's lock (`session-lock.ts`, WebCrypto). The server's lock (`seal.ts`, `node:crypto`). The rows (`supabase-sessions.ts`). |
| `server/` | The settings (`config.ts`), the page's state (`page-state.ts`), the Server Actions' work (`vault.ts`) and the actions (`actions.ts`). Save and open answer the site's 404 while `BRAND_BOOK` is off; forget only needs a sign-in, so a person can always remove their data. |
| `client/` | The page's state machine (`my-cloud-machine.ts`, which never holds a secret), its hook (`use-my-cloud.ts`) and the browser's composition root (`services.ts`). |
| `ui/` | The page (`my-cloud.tsx`), the QR code drawn as React SVG elements from `uqr`'s matrix, never as HTML (`qr-code.tsx`), and the page's text (`my-cloud-content.ts`). |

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

The end-to-end scenarios are [698](../../../../../docs/scenarios/698-my-cloud-connect.md), on the fake Telegram. The real adapter is tried by hand with a test account before each release that changes it.
