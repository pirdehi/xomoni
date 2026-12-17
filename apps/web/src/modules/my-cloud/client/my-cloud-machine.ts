// Cloud's page as a state machine (ADR-0069, #698): which step the person is on, and what each event moves it to.
// Pure: no React, no browser and no secret. The QR link is public for the minute it lives; the passphrase, the cloud
// password and the session never enter the state, so nothing that renders or logs it can leak them. Once connected,
// the state holds the files read so far (#699), what opening one came to (#700): the `memori` folder, the file being
// saved, and the file shown, the files being uploaded (#701), one at a time, each with its progress and how it ended,
// and the person's folders (#702): the index read from their Saved Messages, the folder open in the list with its
// files, and the person's last change. Only here, in memory, and gone with the connected step. The files' bytes are
// never in the state: the hook keeps them. The effects that cause the events are `use-my-cloud.ts`'s.
import type { CloudFile, FilesCursor, FilesPage, ListFilesFailure } from '../domain/files';
import {
  type Folder,
  type FolderChange,
  type FolderChangeProblem,
  type FolderFailure,
  type FolderIndex,
  filesInFolders,
} from '../domain/folders';
import type { SaveFailure } from '../domain/saving';
import { type UploadFailure, uploadProblem } from '../domain/upload';
import type { MyCloudConnection } from '../domain/settings';
import type { SaveProblem, UnlockProblem } from '../application/connect';
import type { FolderProblem, OpenedFile } from '../application/open-file';
import type { MemoriState } from '../application/ports';

export type { SaveProblem, UnlockProblem } from '../application/connect';

/**
 * Why the unlock form says its passphrase didn't open Cloud: an `UnlockProblem` the person can act on there, or the
 * page's Telegram client not loading. `none` and `ended` aren't among them: they go back to the introduction.
 */
export type UnlockFormProblem = Exclude<UnlockProblem, 'none' | 'ended'> | 'load-failed';

/**
 * Why the page shows its start again, said above it:
 * - `ended`: the kept session couldn't be used any more (Telegram ended it, or the server can't read it), and is
 *   deleted;
 * - `disconnected`: the person disconnected, and Telegram ended the session;
 * - `disconnected-here`: the person disconnected, but Telegram couldn't be told; the session still shows in
 *   Telegram's Devices;
 * - `sign-in-failed`: the QR sign-in stopped (Telegram refused, or the network went);
 * - `load-failed`: the page couldn't load its Telegram client;
 * - `locked`: the person locked Cloud in this browser.
 */
export type MyCloudNotice =
  'ended' | 'disconnected' | 'disconnected-here' | 'sign-in-failed' | 'load-failed' | 'locked';

/**
 * Why the files couldn't be read, as the list says it: Telegram couldn't be reached (`network`), or asked to wait
 * `waitSeconds` (`flood`). A session Telegram ended isn't among them: it leaves the connected step.
 */
export type FilesProblem = Exclude<ListFilesFailure, { kind: 'session-ended' }>;

/** The files read so far in the connected step, or in a folder, newest first. */
export interface FilesState {
  /** Each file once, in the order Telegram gave them. */
  readonly files: readonly CloudFile[];
  /** Where the next page starts; null once the last page is read (or before the first). */
  readonly next: FilesCursor;
  /** True once a first page arrived: until then the list isn't known, so it isn't empty either. */
  readonly loaded: boolean;
  /** True while a page is being read. */
  readonly loading: boolean;
  /** Why the last read failed, until the next one starts. */
  readonly problem: FilesProblem | null;
  /** The ids of the files the newest page added: the top level reads on at once while they are mostly in folders. */
  readonly lastPage: readonly number[];
}

/** The files state of a connection just opened: its first page is being read. */
export const FIRST_FILES: FilesState = {
  files: [],
  next: null,
  loaded: false,
  loading: true,
  problem: null,
  lastPage: [],
};

/** True when the list can read another page: one follows, and nothing is being read or failed. */
export function canReadMore(files: FilesState): boolean {
  return files.loaded && files.next !== null && !files.loading && files.problem === null;
}

/** `page` added to `state`'s files, each file once (a file already listed isn't listed again). */
function withPage(state: FilesState, page: FilesPage): FilesState {
  const seen = new Set(state.files.map((file) => file.id));
  const added = page.files.filter((file) => {
    if (seen.has(file.id)) return false;
    seen.add(file.id);
    return true;
  });
  return {
    files: [...state.files, ...added],
    next: page.next,
    loaded: true,
    loading: false,
    problem: null,
    lastPage: added.map((file) => file.id),
  };
}

/**
 * Why the folders couldn't be read, or a change to them couldn't be kept, as the page says it: a `FolderFailure` but
 * `session-ended`, which leaves the connected step as it does when listing.
 */
export type FolderIndexProblem = Exclude<FolderFailure, { kind: 'session-ended' }>;

/** The person's folders as the page knows them (#702). */
export type FoldersState =
  /** Being read, after unlocking beside the files, or again after a failure: the top level waits for them. */
  | { readonly kind: 'loading' }
  /** Read: the newest index the page has, with no folder when Saved Messages hold none (or another app's file). */
  | { readonly kind: 'ready'; readonly index: FolderIndex }
  /** Written by a newer Xomoni: no folder is shown or changed here, and every file is listed at the top level. */
  | { readonly kind: 'newer' }
  /** Couldn't be read, until *Try again*: every file is listed at the top level meanwhile. */
  | { readonly kind: 'failed'; readonly problem: FolderIndexProblem };

/** The folders of a connection just opened: being read. */
export const FIRST_FOLDERS: FoldersState = { kind: 'loading' };

/** No file at all. */
const NO_FILES: ReadonlySet<number> = new Set();

/** The files the top level doesn't show: those in a folder, once the folders are read. */
export function hiddenFiles(folders: FoldersState): ReadonlySet<number> {
  return folders.kind === 'ready' ? filesInFolders(folders.index) : NO_FILES;
}

/** A page showing fewer files than this at the top level, the others being in folders, is followed by the next. */
export const FEW_FILES_SHOWN = 10;

/** The most pages read on their own in a row while they show few files at the top level. */
export const AUTO_READS_MAX = 5;

/**
 * True when the newest page read shows fewer than `FEW_FILES_SHOWN` files at the top level because the others are in
 * folders, and more pages are left: the next is read at once (at most `AUTO_READS_MAX` in a row, the hook's count).
 */
export function fewShown(files: FilesState, folders: FoldersState): boolean {
  if (!files.loaded || files.loading || files.problem || files.next === null) return false;
  const hidden = hiddenFiles(folders);
  const shown = files.lastPage.filter((id) => !hidden.has(id)).length;
  return shown < FEW_FILES_SHOWN && shown < files.lastPage.length;
}

/** The files the top level shows, newest first: those read so far that are in no folder. */
export function topLevelFiles(files: FilesState, folders: FoldersState): readonly CloudFile[] {
  const hidden = hiddenFiles(folders);
  return hidden.size === 0 ? files.files : files.files.filter((file) => !hidden.has(file.id));
}

/** Folder `id`, or null when the folders aren't read or it is gone. */
export function folderById(folders: FoldersState, id: string): Folder | null {
  return folders.kind === 'ready' ? (folders.index.folders.find((folder) => folder.id === id) ?? null) : null;
}

/** The folder open in the list (#702): its id, and its files read so far, newest first. */
export interface InFolder {
  readonly id: string;
  readonly files: FilesState;
}

/** The open folder's files the page shows: those read so far that are in it now, so a file moved out goes at once. */
export function folderFiles(inFolder: InFolder, folders: FoldersState): readonly CloudFile[] {
  const folder = folderById(folders, inFolder.id);
  if (!folder) return [];
  const held = new Set(folder.files);
  return inFolder.files.files.filter((file) => held.has(file.id));
}

/** A change the person asks for (#702), with the names the page says it with. */
export type FolderAsk =
  /** *New folder*: `id` is new (`newFolderId`) and kept for *Try again*, so a change made twice makes one folder. */
  | { readonly kind: 'create'; readonly id: string; readonly name: string }
  /** *Rename* folder `id`, named `was`, to `name`. */
  | { readonly kind: 'rename'; readonly id: string; readonly was: string; readonly name: string }
  /** *Delete* folder `id`, named `name`: its files go back to the top level. */
  | { readonly kind: 'delete'; readonly id: string; readonly name: string }
  /** *Move to*: `file` into folder `to`, or back to the top level (null). */
  | {
      readonly kind: 'move';
      readonly file: CloudFile;
      readonly to: { readonly id: string; readonly name: string } | null;
    };

/** The change `ask` makes to the index. */
export function folderChangeOf(ask: FolderAsk): FolderChange {
  switch (ask.kind) {
    case 'create':
      return { kind: 'create', id: ask.id, name: ask.name };
    case 'rename':
      return { kind: 'rename', id: ask.id, name: ask.name };
    case 'delete':
      return { kind: 'delete', id: ask.id };
    case 'move':
      return { kind: 'move', files: [ask.file.id], to: ask.to?.id ?? null };
  }
}

/** Where the person's last change is: under way, kept, refused (nothing written), or failed (Telegram's reason). */
export type FolderWorkStatus =
  | { readonly kind: 'saving' }
  | { readonly kind: 'done' }
  | { readonly kind: 'refused'; readonly problem: FolderChangeProblem | 'full' }
  | { readonly kind: 'failed'; readonly problem: FolderIndexProblem };

/** The person's last change to the folders, and where it is: one at a time. */
export interface FolderWork {
  readonly ask: FolderAsk;
  readonly status: FolderWorkStatus;
}

/** The `memori` folder as the page knows it: being looked up (`checking`), or what the browser said. */
export type MemoriView = { kind: 'checking' } | MemoriState;

/**
 * Why a file didn't open, as its row says it: a `SaveFailure` but `session-ended` (which leaves the connected step),
 * or why asking for the folder gave none (`FolderProblem`: the picker closed, access refused).
 */
export type FileProblem = Exclude<SaveFailure, { kind: 'session-ended' }> | FolderProblem;

/** The one file being saved: its id, its name in the list, the bytes received and its size. */
export interface Saving {
  readonly id: number;
  readonly title: string;
  readonly received: number;
  readonly total: number;
}

/** What a file's row says once its file is saved but not shown (a kind the browser can't show, or empty), or failed. */
export type OpenNote =
  | {
      readonly id: number;
      readonly kind: 'saved';
      readonly name: string;
      readonly where: OpenedFile['where'];
      /** Downloaded because the browser won't put this kind of file in a folder (#731). */
      readonly folderRefused: boolean;
      readonly fromCopy: boolean;
      readonly empty: boolean;
    }
  | { readonly id: number; readonly kind: 'problem'; readonly problem: FileProblem };

/** The file the viewer shows: its row's id, its name in the list, and the saved file with its preview. */
export interface Viewing {
  readonly id: number;
  readonly title: string;
  readonly opened: OpenedFile & { preview: NonNullable<OpenedFile['preview']> };
}

/** Opening files in the connected step: the folder, the one file being saved, the last row's note, and the viewer. */
export interface OpenState {
  readonly memori: MemoriView;
  readonly saving: Saving | null;
  readonly note: OpenNote | null;
  readonly viewing: Viewing | null;
}

/** Opening files as a connection opens: the folder is being looked up, and nothing is open. */
export const FIRST_OPEN: OpenState = { memori: { kind: 'checking' }, saving: null, note: null, viewing: null };

/** How much of `saving` is saved, in whole percent (0 to 100), or null for a file of 0 bytes. */
export function savingPercent(saving: Saving): number | null {
  if (saving.total <= 0) return null;
  return Math.min(100, Math.max(0, Math.floor((saving.received / saving.total) * 100)));
}

/**
 * Why a file was refused before a byte was sent: it is empty (Telegram keeps no empty file), it is over the account's
 * limit (`premium` true when the 4 GB limit of Telegram Premium applied, false when it was 2 GB or not known), or it is
 * a folder dropped on the list (#702 brings folders).
 */
export type UploadRefusalReason =
  | { readonly reason: 'empty' }
  | { readonly reason: 'too-large'; readonly premium: boolean }
  | { readonly reason: 'folder' };

/**
 * Why a file didn't finish sending, as its item says it: an `UploadFailure` but `session-ended`, which leaves the
 * connected step as it does when listing.
 */
export type UploadItemFailure = Exclude<UploadFailure, { kind: 'session-ended' }>;

/** Where a file to upload is: waiting its turn, being sent, sent (as file `fileId`), refused, failed or cancelled. */
export type UploadStatus =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'sending' }
  | { readonly kind: 'sent'; readonly fileId: number }
  | { readonly kind: 'refused'; readonly refusal: UploadRefusalReason }
  | { readonly kind: 'failed'; readonly failure: UploadItemFailure }
  | { readonly kind: 'cancelled' };

/**
 * The folder a file goes into (#702), uploaded while that folder was open: `pending` until it is sent, then `moving`
 * while it is put there, and `moved`, or `stayed` at the top level when putting it there failed.
 */
export interface UploadFolder {
  readonly id: string;
  /** Its name as the file was chosen, which the upload's row says. */
  readonly name: string;
  readonly placed: 'pending' | 'moving' | 'moved' | 'stayed';
}

/** One file the person chose or dropped to upload. */
export interface UploadItem {
  /** The page's own id for it, in the order the files were chosen; not a Telegram id. */
  readonly id: number;
  /** The name it is sent under (`uploadName`), which the list will show. */
  readonly name: string;
  /** Its size in bytes (0 for a folder). */
  readonly size: number;
  /** The bytes sent so far in this try. */
  readonly sent: number;
  /** Which try this is: 1, then one more for each *Try again*. */
  readonly tries: number;
  readonly status: UploadStatus;
  /** The folder it goes into once sent; none for a file uploaded at the top level. */
  readonly folder?: UploadFolder;
}

/** A file just chosen or dropped, as the page adds it: refused at once, or waiting its turn. */
export interface UploadAdded {
  readonly id: number;
  readonly name: string;
  readonly size: number;
  readonly refusal: UploadRefusalReason | null;
  /** The folder open as it was chosen, which it goes into once sent (#702); null at the top level. */
  readonly folder?: { readonly id: string; readonly name: string } | null;
}

/** True while `item` may still be sent: waiting or being sent. */
export function uploadPending(item: UploadItem): boolean {
  return item.status.kind === 'waiting' || item.status.kind === 'sending';
}

/**
 * True when `failure` may pass if the file is sent again (*Try again*): the upload broke off, or Telegram asked to
 * wait. A file Telegram refused, or one the browser couldn't read, would fail the same way.
 */
export function uploadRetryable(failure: UploadItemFailure): boolean {
  return failure.kind === 'network' || failure.kind === 'flood';
}

/**
 * Why a file of `size` bytes is refused before a byte is sent, or null to send it: empty, or over the account's limit.
 * While `premium` isn't known (null), only a file over the 4 GB limit of Telegram Premium is refused here, said as the
 * 2 GB one with Premium's beside it; a file between the two waits until the account says.
 */
export function uploadRefusal(size: number, premium: boolean | null): UploadRefusalReason | null {
  const problem = uploadProblem(size, premium ?? true);
  if (problem === 'empty') return { reason: 'empty' };
  if (problem === 'too-large') return { reason: 'too-large', premium: premium === true };
  return null;
}

/** How much of `item` is sent, in whole percent (0 to 100). */
export function uploadPercent(item: UploadItem): number {
  if (item.size <= 0) return 0;
  return Math.min(100, Math.max(0, Math.floor((item.sent / item.size) * 100)));
}

/** One step of the page. `busy` is true while the step waits on Telegram, the lock or the server. */
export type MyCloudView =
  /** The server has no Telegram app or seal key: Cloud isn't available yet. */
  | { step: 'unavailable' }
  /** Nothing kept: what Cloud is, and *Connect Telegram*. */
  | { step: 'intro'; notice: MyCloudNotice | null }
  /** Signing in: the QR code to scan, once Telegram gave one (`link` null until then). */
  | { step: 'qr'; link: string | null }
  /** Signing in: Telegram asks for the account's cloud password; `retry` after a wrong one. */
  | { step: 'password'; hint: string | null; retry: boolean; busy: boolean }
  /** Signed in: the person chooses a passphrase, and the session is locked and kept. */
  | { step: 'passphrase'; busy: boolean; problem: SaveProblem | null }
  /** A session is kept but not open in this page: the passphrase opens it. */
  | { step: 'unlock'; busy: boolean; problem: UnlockFormProblem | null; notice: MyCloudNotice | null }
  /**
   * Open: the person's Saved Messages are reachable from this page, `files` are the files read so far, `open` is what
   * opening them came to, `uploads` the files the person chose to upload, in the order chosen, `folders` the person's
   * folders, `inFolder` the folder open in the list (null at the top level), and `folderWork` their last change to the
   * folders.
   */
  | {
      step: 'connected';
      busy: boolean;
      files: FilesState;
      open: OpenState;
      uploads: readonly UploadItem[];
      folders: FoldersState;
      inFolder: InFolder | null;
      folderWork: FolderWork | null;
    }
  /** Disconnecting left the sealed copy in place: `loggedOut` says whether Telegram ended the session. */
  | { step: 'disconnect-failed'; loggedOut: boolean; busy: boolean };

/** The page's state: the step, and whether the server keeps a session for the person (`saved`). */
export interface MyCloudState {
  readonly saved: boolean;
  readonly view: MyCloudView;
}

/** What happened, from the person, Telegram, the lock or the server. */
export type MyCloudEvent =
  /** *Connect Telegram*, or *Forgot your passphrase?*: a QR sign-in starts. */
  | { type: 'connect' }
  /** Telegram gave a QR link, the first or one replacing an expired one. */
  | { type: 'qr'; link: string }
  /** Telegram asks for the cloud password. */
  | { type: 'ask-password'; hint: string | null; retry: boolean }
  /** The person sent the cloud password to Telegram. */
  | { type: 'password-sent' }
  /** The QR sign-in finished. */
  | { type: 'signed-in' }
  /** The QR sign-in stopped without the person cancelling it. */
  | { type: 'sign-in-failed' }
  /** The page couldn't load its Telegram client. */
  | { type: 'load-failed' }
  /** The person cancelled the sign-in or the passphrase. */
  | { type: 'cancel' }
  /** Locking and keeping the new session started. */
  | { type: 'save-start' }
  /** The new session is kept. */
  | { type: 'saved' }
  /** The new session couldn't be kept. */
  | { type: 'save-failed'; problem: SaveProblem }
  /** Unlocking started. */
  | { type: 'unlock-start' }
  /** The kept session is open. */
  | { type: 'unlocked' }
  /** The kept session didn't open. */
  | { type: 'unlock-failed'; problem: UnlockProblem | 'load-failed' }
  /** The person locked Cloud: the connection is closed, the session stays kept. */
  | { type: 'lock' }
  /** Disconnecting (or deleting the sealed copy again) started. */
  | { type: 'disconnect-start' }
  /** Disconnected: the sealed copy is gone; `loggedOut` says whether Telegram ended the session. */
  | { type: 'disconnected'; loggedOut: boolean }
  /** The sealed copy couldn't be deleted. */
  | { type: 'disconnect-failed'; loggedOut: boolean }
  /** Reading a page of files started (the first, the next, or again after a failure). */
  | { type: 'files-start' }
  /** A page of files arrived. */
  | { type: 'files-page'; page: FilesPage }
  /** A page of files couldn't be read. */
  | { type: 'files-failed'; problem: FilesProblem }
  /**
   * Reading the files or downloading one found Telegram ended the session: the sealed copy is deleted, and the page
   * starts again.
   */
  | { type: 'session-ended' }
  /** The browser said what `memori` folder it has, at first or after the person chose one or allowed access. */
  | { type: 'memori'; state: MemoriState }
  /** Saving file `id` started (or finding its copy in `memori`). */
  | { type: 'open-start'; id: number; title: string; total: number }
  /** File `id`'s bytes arrive. */
  | { type: 'open-progress'; id: number; received: number }
  /** File `id` is saved (or was found) and can be shown or pointed to. */
  | { type: 'opened'; id: number; opened: OpenedFile }
  /** File `id` didn't open. */
  | { type: 'open-failed'; id: number; problem: FileProblem }
  /** The person cancelled saving file `id`: its row is as it was. */
  | { type: 'open-cancelled'; id: number }
  /** The person closed the viewer. */
  | { type: 'viewer-closed' }
  /** The person chose or dropped files to upload: each refused at once, or waiting its turn. */
  | { type: 'uploads-added'; items: readonly UploadAdded[] }
  /** File `id` is refused before a byte of it is sent, at its turn, now that the account's limit is known. */
  | { type: 'upload-refused'; id: number; refusal: UploadRefusalReason }
  /** Sending file `id` started. */
  | { type: 'upload-start'; id: number }
  /** File `id`'s bytes go to Telegram. */
  | { type: 'upload-progress'; id: number; sent: number }
  /** File `id` is in Saved Messages, as `file`: it goes to the top of the list. */
  | { type: 'upload-sent'; id: number; file: CloudFile }
  /** File `id` didn't finish sending. */
  | { type: 'upload-failed'; id: number; failure: UploadItemFailure }
  /** The person cancelled file `id`, being sent or waiting: nothing of it is in Saved Messages. */
  | { type: 'upload-cancelled'; id: number }
  /** *Try again* on failed file `id`: it waits its turn again. */
  | { type: 'upload-retry'; id: number }
  /** The person cleared the files that are done (sent, refused, failed or cancelled). */
  | { type: 'uploads-cleared' }
  /** Upload `id`'s file is in the folder it was uploaded in (`moved`), or stays at the top level (#702). */
  | { type: 'upload-placed'; id: number; moved: boolean }
  /** Reading the folders started: after unlocking, or *Try again*. */
  | { type: 'folders-start' }
  /** The folders were read, or a change brought the newest index, with any other device's changes. */
  | { type: 'folders-ready'; index: FolderIndex }
  /** The index was written by a newer Xomoni. */
  | { type: 'folders-newer' }
  /** The folders couldn't be read. */
  | { type: 'folders-failed'; problem: FolderIndexProblem }
  /** The person opened folder `id`: its first page of files is read. */
  | { type: 'folder-open'; id: string }
  /** The person went back to all files. */
  | { type: 'folder-closed' }
  /** Reading a page of folder `id`'s files started (the first, the next, or again after a failure). */
  | { type: 'folder-files-start'; id: string }
  /** A page of folder `id`'s files arrived. */
  | { type: 'folder-files-page'; id: string; page: FilesPage }
  /** A page of folder `id`'s files couldn't be read. */
  | { type: 'folder-files-failed'; id: string; problem: FilesProblem }
  /** A change the person asked for started, or started again (*Try again*). */
  | { type: 'folder-work-start'; ask: FolderAsk }
  /** It is kept: `index` is the folders now. */
  | { type: 'folder-work-done'; index: FolderIndex }
  /** It was refused, with nothing written: why, and the newest index read. */
  | { type: 'folder-work-refused'; problem: FolderChangeProblem | 'full'; index: FolderIndex }
  /** It failed: Telegram's reason. The folders stay as they were. */
  | { type: 'folder-work-failed'; problem: FolderIndexProblem }
  /** What the last change said is put away: its dialog closed. */
  | { type: 'folder-work-cleared' }
  /** The page is going away (hidden into the back-forward cache): its connection, or an unlock under way, is let go. */
  | { type: 'closed' };

/** The page's start for `saved`: the unlock form while a session is kept, the introduction otherwise. */
function home(saved: boolean, notice: MyCloudNotice | null = null): MyCloudState {
  return saved
    ? { saved, view: { step: 'unlock', busy: false, problem: null, notice } }
    : { saved, view: { step: 'intro', notice } };
}

/** The state a page opens in: unavailable without the server's settings, else the start for `saved`. */
export function initialMyCloudState(connection: MyCloudConnection, saved: boolean): MyCloudState {
  if (connection.mode === 'unavailable') return { saved, view: { step: 'unavailable' } };
  return home(saved);
}

/**
 * The connected step as it opens: its first page of files and its folders are being read, its `memori` folder looked
 * up, nothing uploaded, and the top level shown.
 */
function connectedView(): MyCloudView {
  return {
    step: 'connected',
    busy: false,
    files: FIRST_FILES,
    open: FIRST_OPEN,
    uploads: [],
    folders: FIRST_FOLDERS,
    inFolder: null,
    folderWork: null,
  };
}

/** The connected view of a state, when it is connected and not disconnecting. */
type ConnectedView = Extract<MyCloudView, { step: 'connected' }>;

/** `state` with its connected view changed by `change` (null: unchanged), or `state` itself when not connected. */
function withConnected(state: MyCloudState, change: (view: ConnectedView) => ConnectedView | null): MyCloudState {
  const { view } = state;
  if (view.step !== 'connected' || view.busy) return state;
  const changed = change(view);
  return changed ? { saved: state.saved, view: changed } : state;
}

/** `view` with the folders read as `index`: a folder open in the list that is gone goes back to the top level. */
function withIndex(view: ConnectedView, index: FolderIndex): ConnectedView {
  const folders: FoldersState = { kind: 'ready', index };
  const inFolder = view.inFolder && folderById(folders, view.inFolder.id) ? view.inFolder : null;
  return { ...view, folders, inFolder };
}

/** The open folder's files changed by `change`, when folder `id` is the one open. */
function withFolderFiles(view: ConnectedView, id: string, change: (files: FilesState) => FilesState | null) {
  if (view.inFolder?.id !== id) return null;
  const files = change(view.inFolder.files);
  return files ? { ...view, inFolder: { id, files } } : null;
}

/** The last change, put away unless it is under way. */
function settledWork(work: FolderWork | null): FolderWork | null {
  return work?.status.kind === 'saving' ? work : null;
}

/** The last change, now `status`, when it is under way. */
function withWorkStatus(view: ConnectedView, status: FolderWorkStatus, index?: FolderIndex): ConnectedView | null {
  const work = view.folderWork;
  if (work?.status.kind !== 'saving') return null;
  const changed = index ? withIndex(view, index) : view;
  return { ...changed, folderWork: { ask: work.ask, status } };
}

/** `open` after file `id` opened: shown in the viewer when the browser can show it, else said on its row. */
function withOpened(open: OpenState, id: number, opened: OpenedFile): OpenState {
  const { preview } = opened;
  if (preview) {
    const title = open.saving?.id === id ? open.saving.title : opened.name;
    return { ...open, saving: null, note: null, viewing: { id, title, opened: { ...opened, preview } } };
  }
  const { name, where, folderRefused, fromCopy, empty } = opened;
  const note = { id, kind: 'saved', name, where, folderRefused, fromCopy, empty } as const;
  return { ...open, saving: null, viewing: null, note };
}

/** The connected step's `open` changed by `change`, or `state` itself when it isn't connected or is disconnecting. */
function withOpen(state: MyCloudState, change: (open: OpenState) => OpenState | null): MyCloudState {
  const { view } = state;
  if (view.step !== 'connected' || view.busy) return state;
  const open = change(view.open);
  return open ? { saved: state.saved, view: { ...view, open } } : state;
}

/**
 * The connected step with upload `id` changed by `change` (null: unchanged), or `state` itself when it isn't connected,
 * is disconnecting, or has no such upload.
 */
function withUpload(
  state: MyCloudState,
  id: number,
  change: (item: UploadItem) => UploadItem | null,
  files?: (files: FilesState) => FilesState,
): MyCloudState {
  const { view } = state;
  if (view.step !== 'connected' || view.busy) return state;
  const item = view.uploads.find((upload) => upload.id === id);
  if (!item) return state;
  const changed = change(item);
  if (!changed) return state;
  const uploads = view.uploads.map((upload) => (upload === item ? changed : upload));
  return { saved: state.saved, view: { ...view, uploads, files: files ? files(view.files) : view.files } };
}

/** `file`, just sent, at the top of `files`, and only there. */
function withSent(files: FilesState, file: CloudFile): FilesState {
  return { ...files, files: [file, ...files.files.filter((listed) => listed.id !== file.id)] };
}

/** True while a QR sign-in runs: the QR code or the cloud password is shown. */
function signingIn(view: MyCloudView): boolean {
  return view.step === 'qr' || view.step === 'password';
}

/**
 * The next state after `event`. An event that doesn't belong to the current step (a late answer after the person
 * cancelled or left) changes nothing.
 */
export function myCloudReducer(state: MyCloudState, event: MyCloudEvent): MyCloudState {
  const { view, saved } = state;
  if (view.step === 'unavailable') return state;
  switch (event.type) {
    case 'connect':
      return view.step === 'intro' || (view.step === 'unlock' && !view.busy)
        ? { saved, view: { step: 'qr', link: null } }
        : state;
    case 'qr':
      return view.step === 'qr' ? { saved, view: { step: 'qr', link: event.link } } : state;
    case 'ask-password':
      return signingIn(view)
        ? { saved, view: { step: 'password', hint: event.hint, retry: event.retry, busy: false } }
        : state;
    case 'password-sent':
      return view.step === 'password' ? { saved, view: { ...view, busy: true } } : state;
    case 'signed-in':
      return signingIn(view) ? { saved, view: { step: 'passphrase', busy: false, problem: null } } : state;
    case 'sign-in-failed':
      return signingIn(view) ? home(saved, 'sign-in-failed') : state;
    case 'load-failed':
      return view.step === 'qr' ? home(saved, 'load-failed') : state;
    case 'cancel':
      return signingIn(view) || (view.step === 'passphrase' && !view.busy) ? home(saved) : state;
    case 'save-start':
      return view.step === 'passphrase' ? { saved, view: { step: 'passphrase', busy: true, problem: null } } : state;
    case 'saved':
      return view.step === 'passphrase' ? { saved: true, view: connectedView() } : state;
    case 'save-failed':
      return view.step === 'passphrase'
        ? { saved, view: { step: 'passphrase', busy: false, problem: event.problem } }
        : state;
    case 'unlock-start':
      return view.step === 'unlock' ? { saved, view: { ...view, busy: true, problem: null } } : state;
    case 'unlocked':
      return view.step === 'unlock' ? { saved: true, view: connectedView() } : state;
    case 'unlock-failed':
      if (view.step !== 'unlock') return state;
      if (event.problem === 'none') return home(false);
      if (event.problem === 'ended') return home(false, 'ended');
      return { saved, view: { step: 'unlock', busy: false, problem: event.problem, notice: null } };
    case 'lock':
      return view.step === 'connected' && !view.busy ? home(true, 'locked') : state;
    case 'disconnect-start':
      // Disconnecting stops the reading, the saving and the uploads: a page or a file that arrives late isn't taken.
      if (view.step === 'connected') {
        return {
          saved,
          view: {
            ...view,
            busy: true,
            files: { ...view.files, loading: false },
            open: { ...view.open, saving: null },
            uploads: view.uploads.map((item) =>
              uploadPending(item) ? { ...item, sent: 0, status: { kind: 'cancelled' } } : item,
            ),
          },
        };
      }
      return view.step === 'disconnect-failed' ? { saved, view: { ...view, busy: true } } : state;
    case 'disconnected':
      return view.step === 'connected' || view.step === 'disconnect-failed'
        ? home(false, event.loggedOut ? 'disconnected' : 'disconnected-here')
        : state;
    case 'disconnect-failed':
      return view.step === 'connected' || view.step === 'disconnect-failed'
        ? { saved, view: { step: 'disconnect-failed', loggedOut: event.loggedOut, busy: false } }
        : state;
    case 'files-start':
      return view.step === 'connected' && !view.busy
        ? { saved, view: { ...view, files: { ...view.files, loading: true, problem: null } } }
        : state;
    case 'files-page':
      return view.step === 'connected' && view.files.loading
        ? { saved, view: { ...view, files: withPage(view.files, event.page) } }
        : state;
    case 'files-failed':
      return view.step === 'connected' && view.files.loading
        ? { saved, view: { ...view, files: { ...view.files, loading: false, problem: event.problem } } }
        : state;
    case 'session-ended':
      return view.step === 'connected' && !view.busy ? home(false, 'ended') : state;
    case 'memori':
      return withOpen(state, (open) => ({ ...open, memori: event.state }));
    case 'open-start':
      // One file at a time: another can't start while one is saved, or while the viewer shows one.
      return withOpen(state, (open) =>
        open.saving || open.viewing
          ? null
          : { ...open, saving: { id: event.id, title: event.title, received: 0, total: event.total }, note: null },
      );
    case 'open-progress':
      return withOpen(state, (open) =>
        open.saving?.id === event.id ? { ...open, saving: { ...open.saving, received: event.received } } : null,
      );
    case 'opened':
      return withOpen(state, (open) =>
        open.saving?.id === event.id ? withOpened(open, event.id, event.opened) : null,
      );
    case 'open-failed':
      // Also before saving starts: the folder picker closed, or access refused.
      return withOpen(state, (open) =>
        open.viewing || (open.saving && open.saving.id !== event.id)
          ? null
          : { ...open, saving: null, note: { id: event.id, kind: 'problem', problem: event.problem } },
      );
    case 'open-cancelled':
      return withOpen(state, (open) => (open.saving?.id === event.id ? { ...open, saving: null, note: null } : null));
    case 'viewer-closed':
      return withOpen(state, (open) => (open.viewing ? { ...open, viewing: null } : null));
    case 'uploads-added': {
      if (view.step !== 'connected' || view.busy || event.items.length === 0) return state;
      const added = event.items.map(({ id, name, size, refusal, folder }): UploadItem => ({
        id,
        name,
        size,
        sent: 0,
        tries: 1,
        status: refusal ? { kind: 'refused', refusal } : { kind: 'waiting' },
        ...(folder && !refusal ? { folder: { id: folder.id, name: folder.name, placed: 'pending' } } : {}),
      }));
      return { saved, view: { ...view, uploads: [...view.uploads, ...added] } };
    }
    case 'upload-refused':
      return withUpload(state, event.id, (item) =>
        uploadPending(item) ? { ...item, sent: 0, status: { kind: 'refused', refusal: event.refusal } } : null,
      );
    case 'upload-start':
      return withUpload(state, event.id, (item) =>
        item.status.kind === 'waiting' ? { ...item, sent: 0, status: { kind: 'sending' } } : null,
      );
    case 'upload-progress':
      return withUpload(state, event.id, (item) =>
        item.status.kind === 'sending' ? { ...item, sent: Math.min(item.size, Math.max(0, event.sent)) } : null,
      );
    case 'upload-sent': {
      const { file } = event;
      return withUpload(
        state,
        event.id,
        (item) =>
          item.status.kind === 'sending'
            ? {
                ...item,
                sent: item.size,
                status: { kind: 'sent', fileId: file.id },
                ...(item.folder ? { folder: { ...item.folder, placed: 'moving' } } : {}),
              }
            : null,
        (files) => withSent(files, file),
      );
    }
    case 'upload-failed':
      return withUpload(state, event.id, (item) =>
        item.status.kind === 'sending' ? { ...item, status: { kind: 'failed', failure: event.failure } } : null,
      );
    case 'upload-cancelled':
      return withUpload(state, event.id, (item) =>
        uploadPending(item) ? { ...item, sent: 0, status: { kind: 'cancelled' } } : null,
      );
    case 'upload-retry':
      return withUpload(state, event.id, (item) =>
        item.status.kind === 'failed' && uploadRetryable(item.status.failure)
          ? { ...item, sent: 0, tries: item.tries + 1, status: { kind: 'waiting' } }
          : null,
      );
    case 'uploads-cleared':
      return view.step === 'connected' && !view.busy && view.uploads.some((item) => !uploadPending(item))
        ? { saved, view: { ...view, uploads: view.uploads.filter(uploadPending) } }
        : state;
    case 'upload-placed':
      return withConnected(state, (connected) => {
        const item = connected.uploads.find((upload) => upload.id === event.id);
        if (item?.status.kind !== 'sent' || item.folder?.placed !== 'moving') return null;
        const { fileId } = item.status;
        const folder: UploadFolder = { ...item.folder, placed: event.moved ? 'moved' : 'stayed' };
        const uploads = connected.uploads.map((upload) => (upload === item ? { ...item, folder } : upload));
        const file = connected.files.files.find((listed) => listed.id === fileId);
        // Put in the folder open now, the file is listed there, at the top.
        const shown =
          event.moved && file ? withFolderFiles(connected, folder.id, (files) => withSent(files, file)) : null;
        return { ...(shown ?? connected), uploads };
      });
    case 'folders-start':
      return withConnected(state, (connected) =>
        connected.folders.kind === 'failed' ? { ...connected, folders: FIRST_FOLDERS } : null,
      );
    case 'folders-ready':
      return withConnected(state, (connected) => withIndex(connected, event.index));
    case 'folders-newer':
      return withConnected(state, (connected) => ({
        ...connected,
        folders: { kind: 'newer' },
        inFolder: null,
        folderWork: null,
      }));
    case 'folders-failed':
      return withConnected(state, (connected) =>
        connected.folders.kind === 'loading'
          ? { ...connected, folders: { kind: 'failed', problem: event.problem } }
          : null,
      );
    case 'folder-open':
      return withConnected(state, (connected) =>
        folderById(connected.folders, event.id)
          ? {
              ...connected,
              inFolder: { id: event.id, files: FIRST_FILES },
              folderWork: settledWork(connected.folderWork),
            }
          : null,
      );
    case 'folder-closed':
      return withConnected(state, (connected) =>
        connected.inFolder ? { ...connected, inFolder: null, folderWork: settledWork(connected.folderWork) } : null,
      );
    case 'folder-files-start':
      return withConnected(state, (connected) =>
        withFolderFiles(connected, event.id, (files) => ({ ...files, loading: true, problem: null })),
      );
    case 'folder-files-page':
      return withConnected(state, (connected) =>
        withFolderFiles(connected, event.id, (files) => (files.loading ? withPage(files, event.page) : null)),
      );
    case 'folder-files-failed':
      return withConnected(state, (connected) =>
        withFolderFiles(connected, event.id, (files) =>
          files.loading ? { ...files, loading: false, problem: event.problem } : null,
        ),
      );
    case 'folder-work-start':
      return withConnected(state, (connected) =>
        connected.folders.kind === 'ready' && connected.folderWork?.status.kind !== 'saving'
          ? { ...connected, folderWork: { ask: event.ask, status: { kind: 'saving' } } }
          : null,
      );
    case 'folder-work-done':
      return withConnected(state, (connected) => withWorkStatus(connected, { kind: 'done' }, event.index));
    case 'folder-work-refused':
      return withConnected(state, (connected) =>
        withWorkStatus(connected, { kind: 'refused', problem: event.problem }, event.index),
      );
    case 'folder-work-failed':
      return withConnected(state, (connected) => withWorkStatus(connected, { kind: 'failed', problem: event.problem }));
    case 'folder-work-cleared':
      return withConnected(state, (connected) =>
        connected.folderWork && connected.folderWork.status.kind !== 'saving'
          ? { ...connected, folderWork: null }
          : null,
      );
    case 'closed':
      return signingIn(view) ||
        view.step === 'passphrase' ||
        view.step === 'connected' ||
        (view.step === 'unlock' && view.busy)
        ? home(saved)
        : state;
  }
}
