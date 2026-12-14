// My Cloud's Telegram adapter (ADR-0069 §1, §2), with mtcute in the person's browser. The only code in Xomoni that
// calls Telegram. It reaches nothing but the person's own account and, from #699, their own Saved Messages ('me'):
// `mtcute-telegram.test.ts` reads this file and fails on any client method outside its allowlist or any peer but 'me'.
// So keep every Telegram call written as `client.<method>(…)` on a client made by `newClient`.
//
// Loaded only by `load-telegram.ts`'s dynamic import, so mtcute and its WebAssembly crypto are in the My Cloud page's
// chunks alone.
import {
  BaseTelegramClient,
  InputMedia,
  MemoryStorage,
  MtArgumentError,
  TelegramClient,
  type Message,
} from '@mtcute/web';
import type {
  DownloadOptions,
  ResumeFailure,
  TelegramCloud,
  TelegramConnector,
  UploadOptions,
} from '../application/ports';
import {
  FOLDER_INDEX_NAME,
  ListFilesError,
  fallbackName,
  fileKind,
  type CloudFile,
  type FilesPage,
  type ListFilesFailure,
  type TelegramMediaType,
} from '../domain/files';
import { SaveError, type SaveFailure } from '../domain/saving';
import { UPLOAD_PART_BYTES, UploadError, uploadName, type UploadFailure } from '../domain/upload';
import { HISTORY_PAGE, collectFiles } from './files-paging';

/** Xomoni's own Telegram app (ADR-0069 §11): its `api_id` and `api_hash` from my.telegram.org. */
export interface MtcuteSettings {
  apiId: number;
  apiHash: string;
}

/**
 * How long opening a stored session waits for Telegram before it says `network`. mtcute keeps reconnecting while
 * Telegram can't be reached, so without a limit the page would wait for ever.
 */
export const RESUME_TIMEOUT_MS = 20_000;

/**
 * The longest `FLOOD_WAIT` `listFiles` sits out by itself (once a call) before asking again. mtcute already waits out
 * those up to 10 s; a longer one becomes `ListFilesError` `flood`, for the page to say.
 */
export const FLOOD_WAIT_MAX_SECONDS = 60;

/**
 * How long a download may go without a chunk before it stops as `network`. mtcute sits out every `FLOOD_WAIT` during a
 * download by itself and keeps retrying while Telegram can't be reached, so without a limit a broken download would
 * wait for ever.
 */
export const DOWNLOAD_STALL_MS = 90_000;

/**
 * How long an upload may go without Telegram taking a part, or answering the message that sends the file, before it
 * stops as `network`. mtcute sits out every `FLOOD_WAIT` of an upload's parts by itself, however long, and keeps
 * sending them again while Telegram can't be reached, so without a limit a broken upload would wait for ever.
 */
export const UPLOAD_STALL_MS = 90_000;

/** What the adapter needs besides Telegram; tests replace it. */
export interface MtcuteDeps {
  /** Waits `ms`; used to sit out a short `FLOOD_WAIT`. Default: a timer. */
  sleep?: (ms: number) => Promise<void>;
}

/** Telegram's answers that mean the stored session is gone for good: logged out, revoked or the account deleted. */
const SESSION_ENDED = new Set([
  'AUTH_KEY_UNREGISTERED',
  'AUTH_KEY_INVALID',
  'AUTH_KEY_PERM_EMPTY',
  'AUTH_KEY_DUPLICATED',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'USER_DEACTIVATED',
  'USER_DEACTIVATED_BAN',
]);

/** True for an mtcute `RpcError` that says the session no longer works (code 401, or one of `SESSION_ENDED`). */
function sessionEnded(error: unknown): boolean {
  if (!(error instanceof Error) || !('code' in error) || !('text' in error)) return false;
  return error.code === 401 || (typeof error.text === 'string' && SESSION_ENDED.has(error.text));
}

function abortError(): DOMException {
  return new DOMException('The Telegram sign-in was cancelled.', 'AbortError');
}

/**
 * A client whose session lives only in this page's memory (`MemoryStorage`; mtcute's web default is IndexedDB, which
 * ADR-0069 §4 forbids). The updates manager stays off, so the client never catches up on the account's other chats.
 * `pushed` keeps Telegram's pushed updates on, which the QR sign-in needs (`updateLoginToken`); a resumed session
 * turns them off, so Telegram doesn't push the account's other chats to the page.
 */
function newClient(settings: MtcuteSettings, pushed: boolean): TelegramClient {
  const base = new BaseTelegramClient({
    apiId: settings.apiId,
    apiHash: settings.apiHash,
    storage: new MemoryStorage(),
    updates: false,
    disableUpdates: !pushed,
  });
  return new TelegramClient({ client: base, disableUpdates: !pushed });
}

/** Closes a client and ignores errors: called on paths that already have an answer. Safe to call twice. */
async function destroyQuietly(client: TelegramClient): Promise<void> {
  try {
    await client.destroy();
  } catch {
    // Already closed or never connected.
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Telegram did not answer in time.')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** The seconds a `FLOOD_WAIT` (or `FLOOD_PREMIUM_WAIT`) asks for, or null for any other error. */
function floodSeconds(error: unknown): number | null {
  if (!(error instanceof Error) || !('text' in error) || typeof error.text !== 'string') return null;
  if (!error.text.startsWith('FLOOD_')) return null;
  // mtcute turns `FLOOD_WAIT_42` into the text `FLOOD_WAIT_%d` and `seconds: 42`; other flood errors keep their number.
  if ('seconds' in error && typeof error.seconds === 'number') return error.seconds;
  const match = /^FLOOD_(?:PREMIUM_)?WAIT_(\d+)$/.exec(error.text);
  return match ? Number(match[1]) : null;
}

/**
 * Telegram's answer that the file reference a message gave has expired: the message is read again for a fresh one.
 * mtcute says so itself for `FILEREF_UPGRADE_NEEDED`.
 */
function referenceExpired(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ('text' in error && typeof error.text === 'string' && error.text.startsWith('FILE_REFERENCE_')) return true;
  return error.message === 'File ref expired!';
}

function saveFailure(error: unknown): SaveFailure {
  if (error instanceof SaveError) return error.failure;
  const flood = floodSeconds(error);
  if (flood !== null) return { kind: 'flood', waitSeconds: flood };
  if (sessionEnded(error)) return { kind: 'session-ended' };
  return { kind: 'network' };
}

function downloadAborted(): DOMException {
  return new DOMException('The download was cancelled.', 'AbortError');
}

function uploadAborted(): DOMException {
  return new DOMException('The upload was cancelled.', 'AbortError');
}

/**
 * Rejects with `cancelled()` (an `AbortError`) once `signal` aborts (not if it already has); `stop` removes its
 * listener.
 */
function onAbort(signal: AbortSignal, cancelled: () => DOMException): { aborted: Promise<never>; stop: () => void } {
  let listener: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    listener = () => reject(cancelled());
    signal.addEventListener('abort', listener, { once: true });
  });
  // Nobody may be waiting on it when it rejects.
  aborted.catch(() => undefined);
  return {
    aborted,
    stop: () => {
      if (listener) signal.removeEventListener('abort', listener);
    },
  };
}

function listFailure(error: unknown): ListFilesFailure {
  if (error instanceof ListFilesError) return error.failure;
  const flood = floodSeconds(error);
  if (flood !== null) return { kind: 'flood', waitSeconds: flood };
  if (sessionEnded(error)) return { kind: 'session-ended' };
  return { kind: 'network' };
}

/**
 * The file a message holds, or null when it holds none: no media, media that isn't a file (sticker, contact,
 * location, poll, dice, web page, game, invoice, story, paid media…), or My Cloud's own folder index. mtcute's types:
 * `Photo` (no name or MIME type; Telegram's photos are JPEG), `Video` (round video messages too; `isAnimation` for
 * GIFs and silent MP4s), `Audio`, `Voice` and `Document`, each a `RawDocument` with `fileName`, `mimeType` and
 * `fileSize`.
 */
function fileOf(message: Message): CloudFile | null {
  const media = message.media;
  if (!media) return null;
  let type: TelegramMediaType;
  let name: string | null = null;
  let mime: string;
  switch (media.type) {
    case 'photo':
      type = 'photo';
      mime = 'image/jpeg';
      break;
    case 'video':
    case 'audio':
    case 'voice':
    case 'document':
      type = media.type === 'video' && media.isAnimation ? 'animation' : media.type;
      name = media.fileName;
      mime = media.mimeType;
      if (media.type === 'document' && name === FOLDER_INDEX_NAME) return null;
      break;
    default:
      return null;
  }
  return {
    id: message.id,
    name: name || fallbackName(type, message.date),
    size: media.fileSize ?? 0,
    mime,
    kind: fileKind(type, name ?? '', mime),
    date: message.date.toISOString(),
  };
}

/**
 * One page of files from Saved Messages, paged by `collectFiles`. A `FLOOD_WAIT` of up to `FLOOD_WAIT_MAX_SECONDS` is
 * sat out once a call; every failure becomes a `ListFilesError`.
 */
async function listFiles(
  client: TelegramClient,
  cursor: number | null,
  sleep: (ms: number) => Promise<void>,
): Promise<FilesPage> {
  let waited = false;
  const history = async (offsetId: number) => {
    for (;;) {
      try {
        return await client.getHistory('me', { offset: { id: offsetId, date: 0 }, limit: HISTORY_PAGE });
      } catch (error) {
        const seconds = floodSeconds(error);
        if (waited || seconds === null || seconds > FLOOD_WAIT_MAX_SECONDS) throw error;
        waited = true;
        await sleep(seconds * 1000);
      }
    }
  };
  try {
    return await collectFiles(cursor, history, fileOf);
  } catch (error) {
    throw new ListFilesError(listFailure(error));
  }
}

/** The media of a message that is a file My Cloud lists, or null: the same kinds as `fileOf`. */
function fileMediaOf(message: Message | null | undefined) {
  const media = message?.media;
  if (!media) return null;
  switch (media.type) {
    case 'photo':
    case 'video':
    case 'audio':
    case 'voice':
    case 'document':
      return media;
    default:
      return null;
  }
}

/**
 * The bytes of the file in Saved Messages message `id` (#700). The message is read again from the person's own chat
 * (`getMessages('me', id)`, which mtcute answers with null for a message of any other chat) for a fresh file reference,
 * then streamed with `downloadAsIterable`, which yields Telegram's parts in order. When Telegram says the reference
 * expired, the message is read once more and the download goes on from the bytes already received (a multiple of the
 * part size, as Telegram requires). A `FLOOD_WAIT` of up to `FLOOD_WAIT_MAX_SECONDS` on reading the message is sat out
 * once; mtcute sits out those of the download itself, which stops as `network` after `DOWNLOAD_STALL_MS` without a
 * chunk. Cancelling rejects with `AbortError` at once, even while mtcute is still connecting.
 */
async function* downloadFile(
  client: TelegramClient,
  id: number,
  options: DownloadOptions,
  sleep: (ms: number) => Promise<void>,
): AsyncGenerator<Uint8Array, void, undefined> {
  const { signal, onProgress } = options;
  // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
  const cancelled = () => signal.aborted;
  let floodWaited = false;
  const readMedia = async () => {
    for (;;) {
      try {
        const [message] = await client.getMessages('me', id);
        const media = fileMediaOf(message);
        if (!media) throw new SaveError({ kind: 'not-found' });
        return media;
      } catch (error) {
        const seconds = floodSeconds(error);
        if (floodWaited || seconds === null || seconds > FLOOD_WAIT_MAX_SECONDS) throw error;
        floodWaited = true;
        await sleep(seconds * 1000);
      }
    }
  };

  let received = 0;
  let renewed = false;
  const abort = onAbort(signal, downloadAborted);
  try {
    if (cancelled()) throw downloadAborted();
    let media = await Promise.race([readMedia(), abort.aborted]);
    for (;;) {
      if (cancelled()) throw downloadAborted();
      const parts = client.downloadAsIterable(media, {
        offset: received,
        abortSignal: signal,
        stallTimeout: DOWNLOAD_STALL_MS,
      });
      try {
        for (;;) {
          // mtcute misses an abort that comes while it is still connecting; the race doesn't.
          const part = await Promise.race([parts.next(), abort.aborted]);
          if (part.done) return;
          received += part.value.length;
          onProgress?.(received);
          yield part.value;
        }
      } catch (error) {
        if (cancelled() || renewed || !referenceExpired(error) || received % 4096 !== 0) throw error;
        renewed = true;
        media = await Promise.race([readMedia(), abort.aborted]);
      } finally {
        // Stops mtcute's parallel requests; not awaited, as a download stuck connecting never ends its step.
        void parts.return?.(undefined).catch(() => undefined);
      }
    }
  } catch (error) {
    if (cancelled()) throw downloadAborted();
    throw new SaveError(saveFailure(error));
  } finally {
    abort.stop();
  }
}

/** The browser couldn't read part of a file from the computer: moved, deleted or changed since it was chosen. */
class UnreadableFile extends Error {
  constructor(options?: ErrorOptions) {
    super('The file could not be read from the computer.', options);
    this.name = 'UnreadableFile';
  }
}

/**
 * `file` as a stream of parts of `UPLOAD_PART_BYTES`, each read from the disk only when mtcute asks for the next one, so
 * even a file of 4 GB is never in memory whole. A part the browser can't read (`NotReadableError`, `NotFoundError`), or
 * that comes back short, ends the stream with `UnreadableFile`.
 */
function partsOf(file: Blob): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (offset >= file.size) {
          controller.close();
          return;
        }
        const end = Math.min(offset + UPLOAD_PART_BYTES, file.size);
        let part: ArrayBuffer;
        try {
          part = await file.slice(offset, end).arrayBuffer();
        } catch (error) {
          throw new UnreadableFile({ cause: error });
        }
        if (part.byteLength !== end - offset) throw new UnreadableFile();
        offset = end;
        controller.enqueue(new Uint8Array(part));
      },
    },
    { highWaterMark: 0 },
  );
}

/**
 * A watch over an upload: `stalled` rejects with `UploadError` `network` once `ms` pass without `touch()`. `stop()`
 * holds it until the next `touch()`; `fired()` says whether it went off.
 */
function stallWatch(ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fired = false;
  let fail: (error: UploadError) => void = () => undefined;
  const stalled = new Promise<never>((_, reject) => {
    fail = reject;
  });
  // Nobody may be waiting on it when it rejects.
  stalled.catch(() => undefined);
  const stop = () => clearTimeout(timer);
  const touch = () => {
    stop();
    timer = setTimeout(() => {
      fired = true;
      fail(new UploadError({ kind: 'network' }));
    }, ms);
  };
  touch();
  return { stalled, touch, stop, fired: () => fired };
}

/** Telegram's refusal of the file itself: a bad or missing part, an empty or wrong media… (code 400, 403 or 406). */
function refusedByTelegram(error: unknown): boolean {
  return error instanceof Error && 'code' in error && (error.code === 400 || error.code === 403 || error.code === 406);
}

function uploadFailure(error: unknown): UploadFailure {
  if (error instanceof UploadError) return error.failure;
  if (error instanceof UnreadableFile) return { kind: 'unreadable' };
  const flood = floodSeconds(error);
  if (flood !== null) return { kind: 'flood', waitSeconds: flood };
  if (sessionEnded(error)) return { kind: 'session-ended' };
  // mtcute refuses a file over the account's parts itself (`File is too large`), before sending any.
  if (error instanceof MtArgumentError || refusedByTelegram(error)) return { kind: 'refused' };
  return { kind: 'network' };
}

/**
 * The file a message just sent holds, as the list will show it (`fileOf`). Should Telegram ever make it something the
 * list doesn't show, it is described from what was sent.
 */
function sentFile(message: Message, name: string, mime: string, size: number): CloudFile {
  return (
    fileOf(message) ?? {
      id: message.id,
      name,
      size,
      mime,
      kind: fileKind('document', name, mime),
      date: message.date.toISOString(),
    }
  );
}

/**
 * Sends `file` to Saved Messages as a document named `uploadName(requested)` (#701, ADR-0069 §8), in two steps:
 * - mtcute's `uploadFile` sends its parts (the size mtcute picks for the file's size, 128 to 512 KiB, several at once),
 *   reading them from the disk as it goes (`partsOf`) and calling `onProgress` with the bytes Telegram has taken;
 * - `sendMedia('me', InputMedia.document(…))` makes the message: mtcute sends it as `inputMediaUploadedDocument` with
 *   `force_file`, so Telegram keeps a picture or a video byte for byte under its name, with the file's own type
 *   (`application/octet-stream` when the browser knows none).
 *
 * A `FLOOD_WAIT` of up to `FLOOD_WAIT_MAX_SECONDS` on sending the message is sat out once and the message sent again,
 * the parts kept; mtcute sits out those of the parts. Nothing is sent once cancelled: cancelling stops the parts and
 * rejects with `AbortError` at once. If the message was already on its way, or the upload stops after
 * `UPLOAD_STALL_MS` without progress while it is, the message is deleted when Telegram makes it, so nothing is left.
 * Every failure becomes an `UploadError`: `unreadable`, `flood`, `session-ended`, `refused` (an empty file, one over
 * the account's limit, or one Telegram turns down) or `network`.
 */
async function uploadFile(
  client: TelegramClient,
  file: Blob,
  requested: string,
  options: UploadOptions,
  sleep: (ms: number) => Promise<void>,
): Promise<CloudFile> {
  const { signal, onProgress } = options;
  // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
  const cancelled = () => signal.aborted;
  if (cancelled()) throw uploadAborted();
  if (file.size === 0) throw new UploadError({ kind: 'refused' });
  const name = uploadName(requested);
  const mime = file.type || 'application/octet-stream';
  const abort = onAbort(signal, uploadAborted);
  // Stops mtcute's parts: when the person cancels, and once the upload is over, failed or stalled.
  const parts = new AbortController();
  const stopParts = () => parts.abort();
  signal.addEventListener('abort', stopParts, { once: true });
  const watch = stallWatch(UPLOAD_STALL_MS);
  let over = false;
  try {
    const uploading = client.uploadFile({
      file: partsOf(file),
      fileName: name,
      fileMime: mime,
      fileSize: file.size,
      abortSignal: parts.signal,
      progressCallback: (sent) => {
        if (over) return;
        watch.touch();
        onProgress?.(sent);
      },
    });
    // Nobody may be waiting on it when it rejects, once the race below has ended.
    uploading.catch(() => undefined);
    // mtcute misses an abort that comes while it is still connecting; the race doesn't.
    const uploaded = await Promise.race([uploading, abort.aborted, watch.stalled]);
    // The type the file was given, not one mtcute puts in its place (`audio/opus` becomes `audio/ogg`).
    const document = InputMedia.document({ ...uploaded, mime }, { fileName: name });
    let floodWaited = false;
    for (;;) {
      if (cancelled()) throw uploadAborted();
      watch.touch();
      const sending = client.sendMedia('me', document);
      try {
        return sentFile(await Promise.race([sending, abort.aborted, watch.stalled]), name, mime, file.size);
      } catch (error) {
        if (cancelled() || watch.fired()) {
          // Telegram may make the message all the same: it is deleted when it comes.
          void sending.then((sent) => client.deleteMessagesById('me', [sent.id])).catch(() => undefined);
          throw error;
        }
        const seconds = floodSeconds(error);
        if (floodWaited || seconds === null || seconds > FLOOD_WAIT_MAX_SECONDS) throw error;
        floodWaited = true;
        watch.stop();
        await Promise.race([sleep(seconds * 1000), abort.aborted]);
      }
    }
  } catch (error) {
    if (cancelled()) throw uploadAborted();
    throw new UploadError(uploadFailure(error));
  } finally {
    over = true;
    watch.stop();
    parts.abort();
    signal.removeEventListener('abort', stopParts);
    abort.stop();
  }
}

function cloudOf(client: TelegramClient, deps: Required<MtcuteDeps>): TelegramCloud {
  return {
    listFiles: (cursor) => listFiles(client, cursor, deps.sleep),
    downloadFile: (id, options) => downloadFile(client, id, options, deps.sleep),
    uploadFile: (file, name, options) => uploadFile(client, file, name, options, deps.sleep),
    async account() {
      const me = await client.getMe();
      return { premium: me.isPremium };
    },
    exportSession: () => client.exportSession(),
    async logOut() {
      try {
        await client.logOut();
      } finally {
        await destroyQuietly(client);
      }
    },
    close: () => destroyQuietly(client),
  };
}

/**
 * The real Telegram, through mtcute's web client (WebSockets to `*.web.telegram.org`, WebAssembly crypto).
 *
 * - `signInWithQr` runs mtcute's `signInQr`. The cloud password is asked through `askPassword` with Telegram's hint,
 *   fetched once; after a wrong one (`PASSWORD_HASH_INVALID`) it asks again with `retry` true. mtcute checks it by
 *   SRP, so the password goes to Telegram only as a proof. Cancelling closes the client and rejects with `AbortError`;
 *   any other failure closes it and rejects with mtcute's error. While Telegram can't be reached it waits, showing no
 *   QR, until cancelled.
 * - `resume` imports the session and checks it with `getMe`: Telegram's 401 answers (logged out from Devices, revoked,
 *   account deleted) or a session string mtcute can't read give `session-ended`; anything else, including no answer
 *   within `RESUME_TIMEOUT_MS`, gives `network`. A failed resume closes its client.
 * - A cloud's `listFiles` reads only Saved Messages (`'me'`); see `listFiles` above for its paging. A `FLOOD_WAIT` of
 *   up to `FLOOD_WAIT_MAX_SECONDS` is waited out once a call with `deps.sleep`; a longer one, a second one, a 401
 *   answer or anything else rejects with `ListFilesError` (`flood`, `session-ended`, `network`).
 * - A cloud's `downloadFile` reads the message again from `'me'` and streams its file; see `downloadFile` above. It
 *   rejects with `SaveError` (`not-found`, `flood`, `session-ended`, `network`), or `AbortError` when cancelled.
 * - A cloud's `uploadFile` sends a file from the computer to `'me'` as a document (`force_file`), read from the disk
 *   in parts as they go; see `uploadFile` above. It rejects with `UploadError` (`unreadable`, `flood`,
 *   `session-ended`, `refused`, `network`), or `AbortError` when cancelled, leaving nothing in Saved Messages.
 */
export function mtcuteConnector(settings: MtcuteSettings, deps: MtcuteDeps = {}): TelegramConnector {
  const used: Required<MtcuteDeps> = {
    sleep: deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
  };
  return {
    async signInWithQr(handlers) {
      const { signal } = handlers;
      // A function, so TypeScript doesn't take `aborted` as still false after the awaits below.
      const cancelled = () => signal.aborted;
      if (cancelled()) throw abortError();
      const client = newClient(settings, true);
      const stop = () => void destroyQuietly(client);
      signal.addEventListener('abort', stop, { once: true });
      let hint: string | null = null;
      let hintRead = false;
      let retry = false;
      try {
        await client.signInQr({
          onUrlUpdated: (link, expires) => handlers.onQr(link, expires),
          password: async () => {
            if (!hintRead) {
              hint = await client.getPasswordHint();
              hintRead = true;
            }
            return handlers.askPassword(hint, retry);
          },
          invalidPasswordCallback: () => {
            retry = true;
          },
          abortSignal: signal,
        });
      } catch (error) {
        await destroyQuietly(client);
        if (cancelled()) throw abortError();
        throw error;
      } finally {
        signal.removeEventListener('abort', stop);
      }
      if (cancelled()) {
        // Cancelled as the sign-in finished: the person no longer waits for it.
        await destroyQuietly(client);
        throw abortError();
      }
      return cloudOf(client, used);
    },

    async resume(session) {
      const client = newClient(settings, false);
      let failure: ResumeFailure;
      try {
        await client.importSession(session);
      } catch {
        await destroyQuietly(client);
        return { ok: false, failure: 'session-ended' };
      }
      try {
        await withTimeout(client.getMe(), RESUME_TIMEOUT_MS);
        return { ok: true, cloud: cloudOf(client, used) };
      } catch (error) {
        failure = sessionEnded(error) ? 'session-ended' : 'network';
      }
      await destroyQuietly(client);
      return { ok: false, failure };
    },
  };
}
