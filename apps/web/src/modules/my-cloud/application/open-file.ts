// Opening a file of Cloud (#700, ADR-0069 §7): it is saved to the person's `memori` folder as its bytes arrive from
// Telegram, or found there already, or, in a browser with no folder of its own or for a kind of file the browser won't
// put in a folder (#731), handed over as a normal download; then the page may show it. Pure over its ports: the folder
// (`MemoriFolder`), the download (`DeviceDownload`) and Telegram (`TelegramCloud.downloadFile`). Nothing is overwritten
// or deleted (the folder's own rule), and the type a preview gives the bytes comes from `previewOf`, by the name, never
// from Telegram or the file.
//
// The folder must already be ready: choosing it or allowing access again (`MemoriFolder.choose`, `allow`) needs the
// person's click, so the page asks first thing in its click handler, before this runs.
import type { CloudFile } from '../domain/files';
import { DEVICE_DOWNLOAD_MAX, type Preview, SaveError, type SaveFailure, diskName, previewOf } from '../domain/saving';
import type { DeviceDownload, MemoriFolder, MemoriState, SavedFile, TelegramCloud } from './ports';

/** Why a file didn't open: a `SaveFailure`, or the person cancelled. */
export type OpenProblem = SaveFailure | { kind: 'cancelled' };

/** A file saved (or found) and ready to show or point to. */
export interface OpenedFile {
  /** The name it has in `memori`, or as a download: `diskName`'s, or a copy's (`name (2).ext`) when it was taken. */
  name: string;
  /** The saved bytes, read back from `memori`, or the download as it was handed over. */
  file: File;
  /**
   * Where it went: the `memori` folder, or the browser's downloads (a browser without a folder of its own, or a kind of
   * file the browser won't put in one).
   */
  where: 'memori' | 'download';
  /**
   * True when the browser wouldn't put this kind of file in the folder (`name-refused`, #731), so it was downloaded
   * instead; the page says why.
   */
  folderRefused: boolean;
  /** True when the same file was in `memori` already, so nothing was downloaded. */
  fromCopy: boolean;
  /** True for a file of 0 bytes: saved, but there is nothing to show. */
  empty: boolean;
  /** How the page may show it (`previewOf`), or null: a kind the browser can't show, or an empty file. */
  preview: Preview | null;
}

/** What opening a file came to. */
export type OpenOutcome = { ok: true; opened: OpenedFile } | { ok: false; problem: OpenProblem };

/** What opening a file uses: the open connection, the `memori` folder, and the browser's download. */
export interface OpenFileDeps {
  cloud: Pick<TelegramCloud, 'downloadFile'>;
  folder: MemoriFolder;
  device: DeviceDownload;
}

/** How opening a file is cancelled and followed. */
export interface OpenFileOptions {
  /** Aborts the download and the save; a partial file is removed by the folder. */
  signal: AbortSignal;
  /** The bytes received from Telegram so far. */
  onProgress?: (receivedBytes: number) => void;
}

/** True for the `AbortError` a cancelled download, save or picker rejects with. */
export function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}

/**
 * Telegram's download of message `id`, keeping in `side` what went wrong on Telegram's side: a failure that passes
 * through the folder's `save` still says it was the download's (`network`, `flood`, …), not the folder's.
 */
function fromTelegram(
  cloud: OpenFileDeps['cloud'],
  id: number,
  options: OpenFileOptions,
  side: { failure: SaveFailure | null },
): AsyncIterable<Uint8Array> {
  return {
    async *[Symbol.asyncIterator]() {
      try {
        yield* cloud.downloadFile(id, options);
      } catch (error) {
        if (isAbortError(error)) throw error;
        side.failure = error instanceof SaveError ? error.failure : { kind: 'network' };
        throw new SaveError(side.failure);
      }
    },
  };
}

/** True once `signal` has aborted; read through a call, as it changes while the file downloads. */
function aborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

/** True for the folder's `name-refused`: the browser won't put a file of this name in a folder (#731). */
function isNameRefused(error: unknown): boolean {
  return error instanceof SaveError && error.failure.kind === 'name-refused';
}

/**
 * Opens `file`: under `diskName(file.name)`, the copy already in `memori` (same name and size) with nothing
 * downloaded, else the download saved there; in a browser without a folder of its own, a download of at most
 * `DEVICE_DOWNLOAD_MAX` bytes (a larger file is `too-large` before anything downloads). When the folder refuses the
 * name (`name-refused`: a kind of file Chromium won't let a site put in a folder, #731), the file is downloaded the
 * same way, afresh from Telegram, and `folderRefused` says so; over `DEVICE_DOWNLOAD_MAX` it is `name-refused`.
 * Every failure is a named problem: the folder's and the download's `SaveError`s, `network` for any other download
 * failure, `folder-failed` for any other failure of the folder or the device, and `cancelled` once `signal` aborts.
 */
export async function openCloudFile(
  file: CloudFile,
  deps: OpenFileDeps,
  options: OpenFileOptions,
): Promise<OpenOutcome> {
  const { signal } = options;
  if (signal.aborted) return { ok: false, problem: { kind: 'cancelled' } };
  const name = diskName(file.name);
  const telegram: { failure: SaveFailure | null } = { failure: null };
  /** The browser's download of the file; over `DEVICE_DOWNLOAD_MAX`, `tooLarge` before anything downloads. */
  const downloaded = async (tooLarge: SaveFailure): Promise<SavedFile> => {
    if (file.size > DEVICE_DOWNLOAD_MAX) throw new SaveError(tooLarge);
    const download = fromTelegram(deps.cloud, file.id, options, telegram);
    return { name, file: await deps.device.download(name, download, signal) };
  };
  try {
    let saved: SavedFile;
    let fromCopy = false;
    let where: OpenedFile['where'] = 'memori';
    let folderRefused = false;
    if (deps.folder.supported()) {
      try {
        const found = await deps.folder.find(name, file.size);
        if (found) {
          saved = { name, file: found };
          fromCopy = true;
        } else {
          saved = await deps.folder.save(name, fromTelegram(deps.cloud, file.id, options, telegram), signal);
        }
      } catch (error) {
        // The browser won't put this kind of file in a folder (#731): nothing was made, so it is downloaded instead.
        if (!isNameRefused(error) || aborted(signal) || telegram.failure) throw error;
        where = 'download';
        folderRefused = true;
        saved = await downloaded({ kind: 'name-refused' });
      }
    } else {
      where = 'download';
      saved = await downloaded({ kind: 'too-large', maxBytes: DEVICE_DOWNLOAD_MAX });
    }
    const empty = saved.file.size === 0;
    return {
      ok: true,
      opened: {
        name: saved.name,
        file: saved.file,
        where,
        folderRefused,
        fromCopy,
        empty,
        preview: empty ? null : previewOf(file.kind, file.name),
      },
    };
  } catch (error) {
    if (isAbortError(error) || aborted(signal)) return { ok: false, problem: { kind: 'cancelled' } };
    if (telegram.failure) return { ok: false, problem: telegram.failure };
    if (error instanceof SaveError) return { ok: false, problem: error.failure };
    return { ok: false, problem: { kind: 'folder-failed' } };
  }
}

/** Why asking for the folder gave none: the picker closed (`no-folder`), access refused, or the folder failed. */
export type FolderProblem = { kind: 'no-folder' } | { kind: 'folder-denied' } | { kind: 'folder-failed' };

/** What asking the person for the folder came to: ready, or why not, with what the browser has now when it said. */
export type FolderAnswer =
  | { ok: true; state: Extract<MemoriState, { kind: 'ready' }> }
  | { ok: false; problem: FolderProblem; state: MemoriState | null };

/**
 * What `asking` (`MemoriFolder.choose` or `allow`) came to. The picker closed is `no-folder`; a folder still without
 * access, or access refused, is `folder-denied`; any other failure is `folder-failed`.
 */
export async function folderAnswer(asking: Promise<MemoriState>): Promise<FolderAnswer> {
  try {
    const state = await asking;
    return state.kind === 'ready' ? { ok: true, state } : { ok: false, problem: { kind: 'folder-denied' }, state };
  } catch (error) {
    if (isAbortError(error)) return { ok: false, problem: { kind: 'no-folder' }, state: null };
    const denied = error instanceof SaveError && error.failure.kind === 'folder-denied';
    return { ok: false, problem: { kind: denied ? 'folder-denied' : 'folder-failed' }, state: null };
  }
}

/**
 * The `memori` folder this browser has: `unsupported` without the folder API, else what it remembers, or `none` when
 * its memory can't be read (the person then chooses a folder again).
 */
export async function currentFolder(folder: MemoriFolder): Promise<MemoriState> {
  if (!folder.supported()) return { kind: 'unsupported' };
  try {
    return await folder.current();
  } catch {
    return { kind: 'none' };
  }
}
