'use client';
// My Cloud's page in the browser (ADR-0069, #698): the state machine (`my-cloud-machine.ts`) driven by Telegram, the
// person's lock and the server's sealed copy, each injected (`MyCloudServices`), so the page's tests run on fakes.
// The open connection to Telegram is held in a ref, never in state. The passphrase and the cloud password come in as
// arguments and go straight on to the lock or to Telegram; the session string never leaves `application/connect.ts`.
// Nothing is written to localStorage, sessionStorage, IndexedDB or cookies, and nothing is logged. The connection is
// closed when the page is hidden into the back-forward cache or the component goes; a session never kept is logged out
// so it doesn't linger in Telegram's list of devices. Once connected, the files are read a page at a time (#699) into
// the state only: locking, disconnecting or leaving stops the reading, and a page that arrives late is let go of.
// Opening a file (#700) saves it to the person's `memori` folder, one file at a time, then shows it: the folder
// picker, or the browser asking for access again, opens first thing in the person's click, as the browser requires.
// Locking, disconnecting or leaving cancels a save under way. Uploading (#701) sends the files the person chose or
// dropped, one at a time and in order, each refused before a byte is sent when Telegram wouldn't take it; the files'
// bytes stay in a ref, read from the disk only as they are sent. Locking, disconnecting or leaving cancels the file
// being sent and lets go of those waiting. The person's folders (#702) are read beside the files, from the index in
// their own Saved Messages: the top level hides the files in a folder, and reads on at once while a page shows few.
// Changes go one at a time and in order, each on the newest index (`changeFolders`), so a change made on another
// device, or in another tab, is kept; a file uploaded while a folder is open is moved into it once sent.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  type SessionVault,
  closeQuietly,
  disconnect as disconnectCloud,
  discardSession,
  forgetSealedCopy,
  lockAndSave,
  unlockAndResume,
} from '../application/connect';
import { readFilesPage } from '../application/files';
import { changeFolders, loadFolders, readFolderFiles } from '../application/folders';
import { currentFolder, folderAnswer, openCloudFile } from '../application/open-file';
import { type UploadOutcome, uploadCloudFile } from '../application/upload';
import type {
  DeviceDownload,
  MemoriFolder,
  MemoriState,
  SessionLock,
  TelegramCloud,
  TelegramConnector,
} from '../application/ports';
import type { CloudFile, FilesCursor } from '../domain/files';
import { type Folder, folderName, newFolderId } from '../domain/folders';
import type { MyCloudConnection } from '../domain/settings';
import { uploadMaxBytes, uploadName } from '../domain/upload';
import {
  AUTO_READS_MAX,
  type FilesState,
  type FolderAsk,
  type FoldersState,
  type MyCloudState,
  type UploadAdded,
  fewShown,
  folderById,
  folderChangeOf,
  initialMyCloudState,
  myCloudReducer,
  uploadRefusal,
  uploadRetryable,
} from './my-cloud-machine';

export type { SessionVault } from '../application/connect';

/** What My Cloud's page needs from the outside: Telegram (loaded only when needed), the person's lock and the server. */
export interface MyCloudServices {
  /** Loads the Telegram client: mtcute, or the fake for the end-to-end tests. Null when it couldn't be loaded. */
  loadConnector(): Promise<TelegramConnector | null>;
  /** The person's lock (layer 1). */
  lock: SessionLock;
  /** The server's sealed copy, through its Server Actions. */
  vault: SessionVault;
  /** The person's `memori` folder in this browser. */
  folder: MemoriFolder;
  /** The browser's own download, where it keeps no folder. */
  device: DeviceDownload;
}

/** What the person chose or dropped to upload: a file, or a folder of their computer (refused: only files go). */
export type UploadPick = { kind: 'file'; file: File } | { kind: 'folder'; name: string };

/** What the page can do, step by step, and where it is. */
export interface MyCloudControls {
  /** Where the page is. */
  state: MyCloudState;
  /** Starts a QR sign-in (*Connect Telegram*, *Forgot your passphrase?*). */
  connect: () => void;
  /** Cancels the sign-in, or the new session before it is kept; a session never kept is logged out. */
  cancel: () => void;
  /** Sends the cloud password to Telegram, and only there. */
  sendPassword: (password: string) => void;
  /** Locks the new session with `passphrase` and keeps it. Resolves once it is kept or refused. */
  choosePassphrase: (passphrase: string) => Promise<void>;
  /** Opens the kept session with `passphrase`. Resolves once it is open or refused. */
  unlock: (passphrase: string) => Promise<void>;
  /** Closes the connection in this page; the session stays kept. */
  lock: () => void;
  /** Ends the session at Telegram and deletes the sealed copy. */
  disconnect: () => Promise<void>;
  /** After a failed disconnect: deletes the sealed copy again. */
  retryForget: () => Promise<void>;
  /**
   * Reads the next page of files (*Show more*), or the same page again after it failed (*Try again*). Does nothing
   * while a page is being read or once the last one is read.
   */
  moreFiles: () => Promise<void>;
  /**
   * The end of the list came into view: reads the next page as `moreFiles` does, except after `AUTO_READS_MAX` pages
   * read on their own in a row, each showing few files at the top level as the others are in folders (#702). Then
   * *Show more* reads on.
   */
  filesEndInView: () => void;
  /**
   * Opens `file` (*Open*): asks for the folder first when none is chosen, access is needed or `chooseFolder` says so
   * (*Choose folder* after a refusal), then saves it to `memori` and shows it. Call it straight from the click. Does
   * nothing while another file is saved or before the folder is known.
   */
  openFile: (file: CloudFile, options?: { chooseFolder?: boolean }) => void;
  /** Cancels the save under way: nothing is left in `memori`, and its row is as it was. */
  cancelOpen: () => void;
  /** Closes the viewer. */
  closeViewer: () => void;
  /** *Change folder*: asks for another folder, straight from the click. Closing the picker changes nothing. */
  changeFolder: () => void;
  /** *Allow access*: asks the browser for access to the remembered folder again, straight from the click. */
  allowFolder: () => void;
  /**
   * Uploads the files the person chose (*Upload files*) or dropped on the list, after those already waiting: each is
   * refused at once when it is empty, over the account's limit or a folder, else it waits its turn. One file is sent
   * at a time. Chosen while folder `folder` is open (#702), each file is moved into it once sent. Does nothing unless
   * connected.
   */
  addUploads: (picks: readonly UploadPick[], folder?: Folder | null) => void;
  /** *Cancel* on file `id`: stops it while it is sent, or takes it from the line while it waits. Nothing of it stays. */
  cancelUpload: (id: number) => void;
  /** *Try again* on file `id` after it broke off or Telegram asked to wait: it waits its turn again. */
  retryUpload: (id: number) => void;
  /** Clears the uploads that are done (sent, refused, failed or cancelled) from the page. */
  clearUploads: () => void;
  /** *Try again* after the folders couldn't be read (#702). */
  retryFolders: () => void;
  /** Opens folder `id` of My Cloud in the list (#702): its first page of files is read. */
  openFolder: (id: string) => void;
  /** Goes back from the folder open to all files. */
  closeFolder: () => void;
  /**
   * Reads the next page of the open folder's files (*Show more*), or the same page again after it failed (*Try
   * again*). Does nothing while a page is read or once the last one is.
   */
  moreFolderFiles: () => Promise<void>;
  /**
   * Makes a folder named `name` (*New folder*), on the newest index in Saved Messages. Resolves true once it is kept;
   * false when refused or failed (said in `folderWork`), or when another change is under way.
   */
  createFolder: (name: string) => Promise<boolean>;
  /** Renames `folder` to `name`. Resolves as `createFolder` does. */
  renameFolder: (folder: Folder, name: string) => Promise<boolean>;
  /** Deletes `folder`: its files go back to the top level, and stay in Saved Messages. Resolves as `createFolder`. */
  deleteFolder: (folder: Folder) => Promise<boolean>;
  /** *Move to*: moves `file` into `to`, or back to the top level (null). Resolves as `createFolder` does. */
  moveFile: (file: CloudFile, to: Folder | null) => Promise<boolean>;
  /** *Try again* on the last change after it failed: the same change, so a folder made twice is one folder. */
  retryFolderWork: () => Promise<boolean>;
  /** Puts away what the last change said, once it is no longer under way: its dialog closed. */
  clearFolderWork: () => void;
}

/** The connection this page has open, and whether its session is kept (so leaving closes it rather than ending it). */
interface OpenCloud {
  cloud: TelegramCloud;
  kept: boolean;
}

/** Where the reading of files is: the next page's cursor, whether the last page is read, and whether one is read now. */
interface FilesReading {
  next: FilesCursor;
  done: boolean;
  reading: boolean;
}

/** The reading of a connection just opened: from the newest file. */
function freshReading(): FilesReading {
  return { next: null, done: false, reading: false };
}

/** A file to send: its bytes, read from the disk only as they are sent, its own name, and the folder it goes into. */
interface UploadJob {
  readonly id: number;
  readonly file: Blob;
  readonly name: string;
  readonly folder: Folder | null;
}

/**
 * The folder open in the list (#702): its id, its files' ids as the index held them when it was opened, and where
 * their reading is. Replaced when another folder opens, so a page that arrives late is let go of.
 */
interface FolderReading {
  readonly id: string;
  readonly ids: readonly number[];
  next: FilesCursor;
  done: boolean;
  reading: boolean;
}

/** `task` after the changes before it, whatever they came to: the changes to the folders go one at a time. */
function afterChanges(changes: Promise<void>, task: () => Promise<void>): Promise<void> {
  return changes.then(task).catch(() => undefined);
}

/**
 * The uploads of the connection open now: the files waiting their turn (by id, in order), each file that may still be
 * sent (waiting, being sent, or failed with *Try again*), the one being sent, and whether the account has Telegram
 * Premium (null until Telegram says). Replaced, not changed, when the page lets go, so nothing more is sent after
 * locking, disconnecting or leaving.
 */
interface UploadQueue {
  readonly waiting: number[];
  readonly jobs: Map<number, UploadJob>;
  sending: { id: number; controller: AbortController } | null;
  running: boolean;
  premium: boolean | null;
  asking: Promise<boolean | null> | null;
}

/** The uploads of a connection just opened: none. */
function freshUploads(): UploadQueue {
  return { waiting: [], jobs: new Map(), sending: null, running: false, premium: null, asking: null };
}

/**
 * Whether the account has Telegram Premium, which sets its upload limit: asked once per connection, and asked again
 * only after Telegram couldn't say (null).
 */
function premiumOf(queue: UploadQueue, cloud: TelegramCloud): Promise<boolean | null> {
  if (queue.premium !== null) return Promise.resolve(queue.premium);
  queue.asking ??= cloud
    .account()
    .then(
      ({ premium }) => {
        queue.premium = premium;
        return premium;
      },
      () => null,
    )
    .finally(() => {
      queue.asking = null;
    });
  return queue.asking;
}

/** Waits for the person's cloud password; `reject` when they cancel. */
interface PasswordWait {
  resolve(password: string): void;
  reject(reason: Error): void;
}

/** An `AbortError`, as a cancelled sign-in rejects with. */
function abortError(): Error {
  return new DOMException('My Cloud sign-in cancelled', 'AbortError');
}

/** Lets go of a connection: a kept one is closed; one never kept is logged out of Telegram. */
function release(open: OpenCloud | null): void {
  if (!open) return;
  void (open.kept ? closeQuietly(open.cloud) : discardSession(open.cloud));
}

/**
 * My Cloud's page state and actions for the signed-in person `userId`, starting from `saved` (the server keeps a
 * session for them) and `connection` (the server's settings). `services` are fixed for the page's life.
 */
export function useMyCloud({
  connection,
  userId,
  saved,
  services,
}: {
  connection: MyCloudConnection;
  userId: string;
  saved: boolean;
  services: MyCloudServices;
}): MyCloudControls {
  const [state, dispatch] = useReducer(myCloudReducer, undefined, () => initialMyCloudState(connection, saved));
  const connector = useRef<Promise<TelegramConnector | null> | null>(null);
  const open = useRef<OpenCloud | null>(null);
  const signIn = useRef<AbortController | null>(null);
  const password = useRef<PasswordWait | null>(null);
  // Bumped whenever the page lets go of what is running (cancel, lock, leaving), so a late answer is let go of too.
  const generation = useRef(0);
  const loggedOut = useRef(false);
  // Replaced, not changed, when the page lets go, so a read still under way only changes its own.
  const reading = useRef<FilesReading>(freshReading());
  // The one save under way, cancelled by Cancel, Lock, Disconnect or leaving.
  const saving = useRef<AbortController | null>(null);
  // Bumped each time the person is asked for the folder, so the first look-up answering late doesn't undo the answer.
  const folderAsks = useRef(0);
  // The files to upload, replaced when the page lets go; and the next upload's id, new for each file on the page.
  const uploads = useRef<UploadQueue>(freshUploads());
  const uploadIds = useRef(0);
  // The folder open in the list, and the reading of its files.
  const folderReading = useRef<FolderReading | null>(null);
  // The changes to the folders, one at a time and in order: the person's, and the moves of files uploaded in a folder.
  const changes = useRef<Promise<void>>(Promise.resolve());
  // True while the person's change is under way: one at a time.
  const changing = useRef(false);
  // Pages read on their own in a row, while each showed few files at the top level; a read the person asks for resets.
  const autoReads = useRef(0);
  // The files and folders as last shown, for a read the end of the list asks for.
  const shown = useRef<{ files: FilesState; folders: FoldersState } | null>(null);

  const loadConnector = useCallback(async () => {
    connector.current ??= services.loadConnector().catch(() => null);
    const loaded = await connector.current;
    if (!loaded) connector.current = null;
    return loaded;
  }, [services]);

  /** Stops a sign-in that is running and lets go of the open connection. */
  const letGo = useCallback(() => {
    generation.current += 1;
    signIn.current?.abort();
    signIn.current = null;
    password.current?.reject(abortError());
    password.current = null;
    release(open.current);
    open.current = null;
    reading.current = freshReading();
    saving.current?.abort();
    saving.current = null;
    uploads.current.sending?.controller.abort();
    uploads.current = freshUploads();
    folderReading.current = null;
    changes.current = Promise.resolve();
    changing.current = false;
    autoReads.current = 0;
  }, []);

  /** The connection lets go after Telegram ended the session, and the sealed copy, which opens nothing now, goes. */
  const sessionEnded = useCallback(async () => {
    letGo();
    await forgetSealedCopy(services.vault);
    dispatch({ type: 'session-ended' });
  }, [letGo, services]);

  /** Reads the next page of files, or the same page again after it failed. */
  const readMoreFiles = useCallback(async () => {
    const current = open.current;
    const files = reading.current;
    if (!current || files.reading || files.done) return;
    const run = generation.current;
    files.reading = true;
    dispatch({ type: 'files-start' });
    const outcome = await readFilesPage(current.cloud, files.next);
    files.reading = false;
    if (run !== generation.current) return;
    if (outcome.ok) {
      files.next = outcome.page.next;
      files.done = outcome.page.next === null;
      dispatch({ type: 'files-page', page: outcome.page });
    } else if (outcome.failure.kind === 'session-ended') {
      // As when unlocking finds it ended: the connection is let go of and the sealed copy deleted, as it opens nothing.
      await sessionEnded();
    } else dispatch({ type: 'files-failed', problem: outcome.failure });
  }, [sessionEnded]);

  const moreFiles = useCallback(() => {
    autoReads.current = 0;
    return readMoreFiles();
  }, [readMoreFiles]);

  /**
   * Reads the next page without the person asking, with `files` and `folders` as shown: counted while the page before
   * showed few files at the top level, and not past `AUTO_READS_MAX` in a row.
   */
  const readOn = useCallback(
    (files: FilesState, folders: FoldersState) => {
      const read = reading.current;
      if (!open.current || read.reading || read.done) return;
      if (fewShown(files, folders)) {
        if (autoReads.current >= AUTO_READS_MAX) return;
        autoReads.current += 1;
      } else autoReads.current = 0;
      void readMoreFiles();
    },
    [readMoreFiles],
  );

  const filesEndInView = useCallback(() => {
    if (shown.current) readOn(shown.current.files, shown.current.folders);
  }, [readOn]);

  /** Reads the person's folders (#702): after unlocking, beside the files, and on *Try again*. */
  const readFolders = useCallback(async () => {
    const current = open.current;
    if (!current) return;
    const run = generation.current;
    dispatch({ type: 'folders-start' });
    const outcome = await loadFolders(current.cloud);
    if (run !== generation.current) return;
    if (outcome.kind === 'ready') dispatch({ type: 'folders-ready', index: outcome.index });
    else if (outcome.kind === 'newer') dispatch({ type: 'folders-newer' });
    else if (outcome.failure.kind === 'session-ended') await sessionEnded();
    else dispatch({ type: 'folders-failed', problem: outcome.failure });
  }, [sessionEnded]);

  const connect = useCallback(() => {
    letGo();
    dispatch({ type: 'connect' });
    const run = generation.current;
    const controller = new AbortController();
    signIn.current = controller;
    void (async () => {
      const telegram = await loadConnector();
      if (run !== generation.current) return;
      if (!telegram) {
        dispatch({ type: 'load-failed' });
        return;
      }
      try {
        const cloud = await telegram.signInWithQr({
          onQr: (link) => {
            if (run === generation.current) dispatch({ type: 'qr', link });
          },
          askPassword: (hint, retry) =>
            new Promise<string>((resolve, reject) => {
              if (run !== generation.current) {
                reject(abortError());
                return;
              }
              password.current = { resolve, reject };
              dispatch({ type: 'ask-password', hint, retry });
            }),
          signal: controller.signal,
        });
        if (run !== generation.current) {
          void discardSession(cloud);
          return;
        }
        signIn.current = null;
        open.current = { cloud, kept: false };
        dispatch({ type: 'signed-in' });
      } catch {
        if (run !== generation.current) return;
        signIn.current = null;
        password.current = null;
        dispatch({ type: 'sign-in-failed' });
      }
    })();
  }, [letGo, loadConnector]);

  const cancel = useCallback(() => {
    letGo();
    dispatch({ type: 'cancel' });
  }, [letGo]);

  const sendPassword = useCallback((value: string) => {
    const waiting = password.current;
    if (!waiting) return;
    password.current = null;
    dispatch({ type: 'password-sent' });
    waiting.resolve(value);
  }, []);

  const choosePassphrase = useCallback(
    async (passphrase: string) => {
      const current = open.current;
      if (!current || current.kept) return;
      const run = generation.current;
      dispatch({ type: 'save-start' });
      const outcome = await lockAndSave(services, current.cloud, passphrase, userId);
      if (run !== generation.current) return;
      if (outcome.ok) {
        current.kept = true;
        dispatch({ type: 'saved' });
        void moreFiles();
        void readFolders();
        void premiumOf(uploads.current, current.cloud);
      } else dispatch({ type: 'save-failed', problem: outcome.problem });
    },
    [moreFiles, readFolders, services, userId],
  );

  const unlock = useCallback(
    async (passphrase: string) => {
      const run = generation.current;
      dispatch({ type: 'unlock-start' });
      const telegram = await loadConnector();
      if (run !== generation.current) return;
      if (!telegram) {
        dispatch({ type: 'unlock-failed', problem: 'load-failed' });
        return;
      }
      const outcome = await unlockAndResume({ ...services, connector: telegram }, passphrase, userId);
      if (run !== generation.current) {
        if (outcome.ok) void closeQuietly(outcome.cloud);
        return;
      }
      if (outcome.ok) {
        open.current = { cloud: outcome.cloud, kept: true };
        dispatch({ type: 'unlocked' });
        void moreFiles();
        void readFolders();
        void premiumOf(uploads.current, outcome.cloud);
      } else dispatch({ type: 'unlock-failed', problem: outcome.problem });
    },
    [loadConnector, moreFiles, readFolders, services, userId],
  );

  const lock = useCallback(() => {
    letGo();
    dispatch({ type: 'lock' });
  }, [letGo]);

  const disconnect = useCallback(async () => {
    const current = open.current;
    if (!current) return;
    open.current = null;
    // The reading, the saving and the uploads stop: a page or a file still on its way is let go of.
    generation.current += 1;
    reading.current = freshReading();
    saving.current?.abort();
    saving.current = null;
    uploads.current.sending?.controller.abort();
    uploads.current = freshUploads();
    folderReading.current = null;
    changes.current = Promise.resolve();
    changing.current = false;
    dispatch({ type: 'disconnect-start' });
    const outcome = await disconnectCloud(services.vault, current.cloud);
    loggedOut.current = outcome.loggedOut;
    dispatch({ type: outcome.forgotten ? 'disconnected' : 'disconnect-failed', loggedOut: outcome.loggedOut });
  }, [services]);

  const retryForget = useCallback(async () => {
    dispatch({ type: 'disconnect-start' });
    const forgotten = await forgetSealedCopy(services.vault);
    dispatch({ type: forgotten ? 'disconnected' : 'disconnect-failed', loggedOut: loggedOut.current });
  }, [services]);

  const memori = state.view.step === 'connected' ? state.view.open.memori : null;
  const folders = state.view.step === 'connected' ? state.view.folders : null;
  const folderWork = state.view.step === 'connected' ? state.view.folderWork : null;

  /**
   * Moves file `fileId`, just sent as upload `id`, into `folder`, after the changes before it: the index the change
   * came to is shown, with any other device's changes, and the upload says whether the file is there or stayed at the
   * top level (the folder gone, or Telegram's failure).
   */
  const placeUpload = useCallback(
    (cloud: TelegramCloud, id: number, fileId: number, folder: string) => {
      const run = generation.current;
      changes.current = afterChanges(changes.current, async () => {
        if (run !== generation.current) return;
        const outcome = await changeFolders(cloud, { kind: 'move', files: [fileId], to: folder });
        if (run !== generation.current) return;
        if (outcome.kind === 'failed') {
          if (outcome.failure.kind === 'session-ended') await sessionEnded();
          else dispatch({ type: 'upload-placed', id, moved: false });
          return;
        }
        if (outcome.kind === 'changed') dispatch({ type: 'folders-ready', index: outcome.index });
        else if (outcome.problem === 'newer') dispatch({ type: 'folders-newer' });
        else dispatch({ type: 'folders-ready', index: outcome.index });
        dispatch({ type: 'upload-placed', id, moved: outcome.kind === 'changed' });
      });
    },
    [sessionEnded],
  );

  /**
   * Makes the person's change `ask`, after the changes before it, and says what it came to; one at a time. Resolves
   * true once it is kept.
   */
  const changeFoldersFor = useCallback(
    (ask: FolderAsk): Promise<boolean> => {
      const current = open.current;
      if (!current?.kept || folders?.kind !== 'ready' || changing.current) return Promise.resolve(false);
      changing.current = true;
      const run = generation.current;
      dispatch({ type: 'folder-work-start', ask });
      let kept = false;
      changes.current = afterChanges(changes.current, async () => {
        if (run !== generation.current) return;
        const outcome = await changeFolders(current.cloud, folderChangeOf(ask));
        if (run !== generation.current) return;
        changing.current = false;
        if (outcome.kind === 'changed') {
          kept = true;
          dispatch({ type: 'folder-work-done', index: outcome.index });
        } else if (outcome.kind === 'refused') {
          if (outcome.problem === 'newer') dispatch({ type: 'folders-newer' });
          else dispatch({ type: 'folder-work-refused', problem: outcome.problem, index: outcome.index });
        } else if (outcome.failure.kind === 'session-ended') await sessionEnded();
        else dispatch({ type: 'folder-work-failed', problem: outcome.failure });
      });
      return changes.current.then(() => kept);
    },
    [folders, sessionEnded],
  );

  /** Asks for the folder with `asking` (already called, in the click) and says what the browser has now. */
  const askFolder = useCallback((asking: Promise<MemoriState>) => {
    folderAsks.current += 1;
    const run = generation.current;
    return folderAnswer(asking).then((answer) => {
      if (run === generation.current && answer.state) dispatch({ type: 'memori', state: answer.state });
      return run === generation.current ? answer : null;
    });
  }, []);

  const openFile = useCallback(
    (file: CloudFile, { chooseFolder = false }: { chooseFolder?: boolean } = {}) => {
      const current = open.current;
      if (!current || saving.current || !memori || memori.kind === 'checking') return;
      const { folder, device } = services;
      // The browser shows its picker, or asks for access again, only right after a click: ask before any await.
      let asking: Promise<MemoriState> | null = null;
      if (folder.supported()) {
        if (chooseFolder || memori.kind === 'none') asking = folder.choose();
        else if (memori.kind === 'needs-permission') asking = folder.allow();
      }
      const controller = new AbortController();
      saving.current = controller;
      const run = generation.current;
      const done = () => {
        if (saving.current === controller) saving.current = null;
      };
      void (async () => {
        if (asking) {
          const answer = await askFolder(asking);
          if (!answer) return;
          if (!answer.ok) {
            done();
            dispatch({ type: 'open-failed', id: file.id, problem: answer.problem });
            return;
          }
        }
        dispatch({ type: 'open-start', id: file.id, title: file.name, total: file.size });
        const outcome = await openCloudFile(
          file,
          { cloud: current.cloud, folder, device },
          {
            signal: controller.signal,
            onProgress: (received) => {
              if (run === generation.current) dispatch({ type: 'open-progress', id: file.id, received });
            },
          },
        );
        done();
        if (run !== generation.current) return;
        if (outcome.ok) dispatch({ type: 'opened', id: file.id, opened: outcome.opened });
        else if (outcome.problem.kind === 'cancelled') dispatch({ type: 'open-cancelled', id: file.id });
        else if (outcome.problem.kind === 'session-ended') await sessionEnded();
        else dispatch({ type: 'open-failed', id: file.id, problem: outcome.problem });
      })();
    },
    [askFolder, memori, services, sessionEnded],
  );

  const cancelOpen = useCallback(() => {
    saving.current?.abort();
  }, []);

  const closeViewer = useCallback(() => {
    dispatch({ type: 'viewer-closed' });
  }, []);

  const changeFolder = useCallback(() => {
    if (saving.current) return;
    void askFolder(services.folder.choose());
  }, [askFolder, services]);

  const allowFolder = useCallback(() => {
    if (saving.current) return;
    void askFolder(services.folder.allow());
  }, [askFolder, services]);

  /**
   * Sends file `job` of `queue` and says what it came to: sent (at the top of the list), refused, failed or cancelled.
   * The account's limit is asked first for a file over 2 GB, if Telegram hasn't said it yet. Resolves `ended` when
   * Telegram ended the session, which ends the uploads with the connection.
   */
  const sendUpload = useCallback(
    async (queue: UploadQueue, cloud: TelegramCloud, job: UploadJob): Promise<'ended' | null> => {
      const { id, file, name } = job;
      const controller = new AbortController();
      queue.sending = { id, controller };
      dispatch({ type: 'upload-start', id });
      const premium = file.size > uploadMaxBytes(false) ? await premiumOf(queue, cloud) : false;
      let outcome: UploadOutcome;
      if (controller.signal.aborted) outcome = { kind: 'cancelled' };
      else if (premium === null) outcome = { kind: 'failed', failure: { kind: 'network' } };
      else {
        outcome = await uploadCloudFile(cloud, file, name, {
          premium,
          signal: controller.signal,
          onProgress: (sent) => {
            if (queue === uploads.current) dispatch({ type: 'upload-progress', id, sent });
          },
        });
      }
      queue.sending = null;
      if (queue !== uploads.current) return null;
      if (outcome.kind === 'failed') {
        const { failure } = outcome;
        if (failure.kind === 'session-ended') {
          await sessionEnded();
          return 'ended';
        }
        // A file that broke off, or that Telegram asked to wait for, is kept for *Try again*.
        if (!uploadRetryable(failure)) queue.jobs.delete(id);
        dispatch({ type: 'upload-failed', id, failure });
        return null;
      }
      queue.jobs.delete(id);
      if (outcome.kind === 'sent') {
        dispatch({ type: 'upload-sent', id, file: outcome.file });
        // Into the folder it was uploaded in, without holding up the next file.
        if (job.folder !== null) placeUpload(cloud, id, outcome.file.id, job.folder.id);
      } else if (outcome.kind === 'cancelled') dispatch({ type: 'upload-cancelled', id });
      else {
        const { refusal } = outcome;
        dispatch({
          type: 'upload-refused',
          id,
          refusal: refusal === 'empty' ? { reason: 'empty' } : { reason: 'too-large', premium: premium === true },
        });
      }
      return null;
    },
    [placeUpload, sessionEnded],
  );

  /** Sends the files waiting in `queue`, one at a time and in order, until none is left or the page lets go of them. */
  const sendUploads = useCallback(
    async (queue: UploadQueue, cloud: TelegramCloud) => {
      if (queue.running) return;
      queue.running = true;
      try {
        for (let id = queue.waiting.shift(); id !== undefined; id = queue.waiting.shift()) {
          if (queue !== uploads.current) return;
          const job = queue.jobs.get(id);
          if (job && (await sendUpload(queue, cloud, job)) === 'ended') return;
        }
      } finally {
        queue.running = false;
      }
    },
    [sendUpload],
  );

  const addUploads = useCallback(
    (picks: readonly UploadPick[], folder: Folder | null = null) => {
      const current = open.current;
      if (!current?.kept || picks.length === 0) return;
      const queue = uploads.current;
      const items = picks.map((pick): UploadAdded => {
        uploadIds.current += 1;
        const id = uploadIds.current;
        if (pick.kind === 'folder') return { id, name: uploadName(pick.name), size: 0, refusal: { reason: 'folder' } };
        const { file } = pick;
        const refusal = uploadRefusal(file.size, queue.premium);
        if (!refusal) {
          queue.jobs.set(id, { id, file, name: file.name, folder });
          queue.waiting.push(id);
        }
        return {
          id,
          name: uploadName(file.name),
          size: file.size,
          refusal,
          folder: folder && { id: folder.id, name: folder.name },
        };
      });
      dispatch({ type: 'uploads-added', items });
      void sendUploads(queue, current.cloud);
    },
    [sendUploads],
  );

  const cancelUpload = useCallback((id: number) => {
    const queue = uploads.current;
    // The file being sent stops at its next part; what it came to is said once it stopped (or finished after all).
    if (queue.sending?.id === id) {
      queue.sending.controller.abort();
      return;
    }
    const at = queue.waiting.indexOf(id);
    if (at === -1) return;
    queue.waiting.splice(at, 1);
    queue.jobs.delete(id);
    dispatch({ type: 'upload-cancelled', id });
  }, []);

  const retryUpload = useCallback(
    (id: number) => {
      const current = open.current;
      const queue = uploads.current;
      if (!current?.kept || !queue.jobs.has(id) || queue.sending?.id === id || queue.waiting.includes(id)) return;
      queue.waiting.push(id);
      dispatch({ type: 'upload-retry', id });
      void sendUploads(queue, current.cloud);
    },
    [sendUploads],
  );

  const clearUploads = useCallback(() => {
    const queue = uploads.current;
    for (const id of [...queue.jobs.keys()]) {
      if (queue.sending?.id !== id && !queue.waiting.includes(id)) queue.jobs.delete(id);
    }
    dispatch({ type: 'uploads-cleared' });
  }, []);

  const retryFolders = useCallback(() => {
    if (folders?.kind === 'failed') void readFolders();
  }, [folders, readFolders]);

  const moreFolderFiles = useCallback(async () => {
    const current = open.current;
    const folder = folderReading.current;
    if (!current || !folder || folder.reading || folder.done) return;
    const run = generation.current;
    folder.reading = true;
    dispatch({ type: 'folder-files-start', id: folder.id });
    const outcome = await readFolderFiles(current.cloud, folder.ids, folder.next);
    folder.reading = false;
    if (run !== generation.current || folder !== folderReading.current) return;
    if (outcome.ok) {
      folder.next = outcome.page.next;
      folder.done = outcome.page.next === null;
      dispatch({ type: 'folder-files-page', id: folder.id, page: outcome.page });
    } else if (outcome.failure.kind === 'session-ended') await sessionEnded();
    else dispatch({ type: 'folder-files-failed', id: folder.id, problem: outcome.failure });
  }, [sessionEnded]);

  const openFolder = useCallback(
    (id: string) => {
      const folder = folders ? folderById(folders, id) : null;
      if (!open.current || !folder) return;
      folderReading.current = { id, ids: folder.files, next: null, done: false, reading: false };
      dispatch({ type: 'folder-open', id });
      void moreFolderFiles();
    },
    [folders, moreFolderFiles],
  );

  const closeFolder = useCallback(() => {
    folderReading.current = null;
    dispatch({ type: 'folder-closed' });
  }, []);

  const createFolder = useCallback(
    (name: string) =>
      changeFoldersFor({
        kind: 'create',
        id: newFolderId(crypto.getRandomValues(new Uint8Array(12))),
        name: folderName(name),
      }),
    [changeFoldersFor],
  );

  const renameFolder = useCallback(
    (folder: Folder, name: string) =>
      changeFoldersFor({ kind: 'rename', id: folder.id, was: folder.name, name: folderName(name) }),
    [changeFoldersFor],
  );

  const deleteFolder = useCallback(
    (folder: Folder) => changeFoldersFor({ kind: 'delete', id: folder.id, name: folder.name }),
    [changeFoldersFor],
  );

  const moveFile = useCallback(
    (file: CloudFile, to: Folder | null) =>
      changeFoldersFor({ kind: 'move', file, to: to ? { id: to.id, name: to.name } : null }),
    [changeFoldersFor],
  );

  const retryFolderWork = useCallback(
    () => (folderWork?.status.kind === 'failed' ? changeFoldersFor(folderWork.ask) : Promise.resolve(false)),
    [changeFoldersFor, folderWork],
  );

  const clearFolderWork = useCallback(() => {
    dispatch({ type: 'folder-work-cleared' });
  }, []);

  // At the top level, a page whose files are mostly in folders shows few: the next is read at once, a few in a row.
  const files = state.view.step === 'connected' ? state.view.files : null;
  const atTopLevel = state.view.step === 'connected' && state.view.inFolder === null;
  useEffect(() => {
    shown.current = files && folders ? { files, folders } : null;
    if (files && folders && atTopLevel && fewShown(files, folders)) readOn(files, folders);
  }, [atTopLevel, files, folders, readOn]);

  // Once connected, the folder this browser remembers, if any: until it is known, *Open* waits.
  const connectedNow = state.view.step === 'connected';
  useEffect(() => {
    if (!connectedNow) return;
    const asks = folderAsks.current;
    const run = generation.current;
    void currentFolder(services.folder).then((found) => {
      if (run === generation.current && asks === folderAsks.current) dispatch({ type: 'memori', state: found });
    });
  }, [connectedNow, services]);

  // Leaving: hidden into the back-forward cache (`pagehide`) or unmounted, the connection closes.
  useEffect(() => {
    const onPageHide = () => {
      letGo();
      dispatch({ type: 'closed' });
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      letGo();
    };
  }, [letGo]);

  return {
    state,
    connect,
    cancel,
    sendPassword,
    choosePassphrase,
    unlock,
    lock,
    disconnect,
    retryForget,
    moreFiles,
    filesEndInView,
    openFile,
    cancelOpen,
    closeViewer,
    changeFolder,
    allowFolder,
    addUploads,
    cancelUpload,
    retryUpload,
    clearUploads,
    retryFolders,
    openFolder,
    closeFolder,
    moreFolderFiles,
    createFolder,
    renameFolder,
    deleteFolder,
    moveFile,
    retryFolderWork,
    clearFolderWork,
  };
}
