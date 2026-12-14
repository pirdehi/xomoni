// My Cloud's page as a state machine (ADR-0069, #698): which step the person is on, and what each event moves it to.
// Pure: no React, no browser and no secret. The QR link is public for the minute it lives; the passphrase, the cloud
// password and the session never enter the state, so nothing that renders or logs it can leak them. Once connected,
// the state holds the files read so far (#699): only here, in memory, and gone with the connected step. The effects
// that cause the events are `use-my-cloud.ts`'s.
import type { CloudFile, FilesCursor, FilesPage, ListFilesFailure } from '../domain/files';
import type { MyCloudConnection } from '../domain/settings';
import type { SaveProblem, UnlockProblem } from '../application/connect';

export type { SaveProblem, UnlockProblem } from '../application/connect';

/**
 * Why the unlock form says its passphrase didn't open My Cloud: an `UnlockProblem` the person can act on there, or the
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
 * - `locked`: the person locked My Cloud in this browser.
 */
export type MyCloudNotice =
  'ended' | 'disconnected' | 'disconnected-here' | 'sign-in-failed' | 'load-failed' | 'locked';

/**
 * Why the files couldn't be read, as the list says it: Telegram couldn't be reached (`network`), or asked to wait
 * `waitSeconds` (`flood`). A session Telegram ended isn't among them: it leaves the connected step.
 */
export type FilesProblem = Exclude<ListFilesFailure, { kind: 'session-ended' }>;

/** The files read so far in the connected step, newest first. */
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
}

/** The files state of a connection just opened: its first page is being read. */
export const FIRST_FILES: FilesState = { files: [], next: null, loaded: false, loading: true, problem: null };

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
  return { files: [...state.files, ...added], next: page.next, loaded: true, loading: false, problem: null };
}

/** One step of the page. `busy` is true while the step waits on Telegram, the lock or the server. */
export type MyCloudView =
  /** The server has no Telegram app or seal key: My Cloud isn't available yet. */
  | { step: 'unavailable' }
  /** Nothing kept: what My Cloud is, and *Connect Telegram*. */
  | { step: 'intro'; notice: MyCloudNotice | null }
  /** Signing in: the QR code to scan, once Telegram gave one (`link` null until then). */
  | { step: 'qr'; link: string | null }
  /** Signing in: Telegram asks for the account's cloud password; `retry` after a wrong one. */
  | { step: 'password'; hint: string | null; retry: boolean; busy: boolean }
  /** Signed in: the person chooses a passphrase, and the session is locked and kept. */
  | { step: 'passphrase'; busy: boolean; problem: SaveProblem | null }
  /** A session is kept but not open in this page: the passphrase opens it. */
  | { step: 'unlock'; busy: boolean; problem: UnlockFormProblem | null; notice: MyCloudNotice | null }
  /** Open: the person's Saved Messages are reachable from this page, and `files` are the files read so far. */
  | { step: 'connected'; busy: boolean; files: FilesState }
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
  /** The person locked My Cloud: the connection is closed, the session stays kept. */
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
  /** Reading the files found Telegram ended the session: the sealed copy is deleted, and the page starts again. */
  | { type: 'files-ended' }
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

/** The connected step as it opens: its first page of files is being read. */
function connectedView(): MyCloudView {
  return { step: 'connected', busy: false, files: FIRST_FILES };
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
      // Disconnecting stops the reading: a page that arrives late isn't added.
      if (view.step === 'connected') {
        return { saved, view: { ...view, busy: true, files: { ...view.files, loading: false } } };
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
    case 'files-ended':
      return view.step === 'connected' && !view.busy ? home(false, 'ended') : state;
    case 'closed':
      return signingIn(view) ||
        view.step === 'passphrase' ||
        view.step === 'connected' ||
        (view.step === 'unlock' && view.busy)
        ? home(saved)
        : state;
  }
}
