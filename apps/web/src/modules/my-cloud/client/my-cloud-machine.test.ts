import { describe, expect, it } from 'vitest';
import type { CloudFile, FilesPage } from '../domain/files';
import type { OpenedFile } from '../application/open-file';
import {
  FIRST_FILES,
  FIRST_OPEN,
  type FilesState,
  type OpenState,
  type MyCloudEvent,
  type MyCloudState,
  type MyCloudView,
  canReadMore,
  initialMyCloudState,
  myCloudReducer,
  savingPercent,
} from './my-cloud-machine';

const LIVE = { mode: 'live', apiId: 1, apiHash: '0'.repeat(32) } as const;

/** A file opened as `name`, with `preview`. */
function opened(name: string, preview: OpenedFile['preview'], more: Partial<OpenedFile> = {}): OpenedFile {
  return { name, file: new File(['x'], name), where: 'memori', fromCopy: false, empty: false, preview, ...more };
}

/** Runs `events` from `state`. */
const run = (state: MyCloudState, ...events: MyCloudEvent[]) => events.reduce(myCloudReducer, state);

const intro = initialMyCloudState(LIVE, false);
const unlock = initialMyCloudState(LIVE, true);
const qr = run(intro, { type: 'connect' });
const password = run(qr, { type: 'ask-password', hint: 'pet', retry: false });
const passphrase = run(qr, { type: 'signed-in' });
const connected = run(passphrase, { type: 'save-start' }, { type: 'saved' });

/** Every event, once, for the "nothing else moves" checks. */
const ALL_EVENTS: MyCloudEvent[] = [
  { type: 'connect' },
  { type: 'qr', link: 'tg://login?token=a' },
  { type: 'ask-password', hint: null, retry: false },
  { type: 'password-sent' },
  { type: 'signed-in' },
  { type: 'sign-in-failed' },
  { type: 'load-failed' },
  { type: 'cancel' },
  { type: 'save-start' },
  { type: 'saved' },
  { type: 'save-failed', problem: 'failed' },
  { type: 'unlock-start' },
  { type: 'unlocked' },
  { type: 'unlock-failed', problem: 'network' },
  { type: 'lock' },
  { type: 'disconnect-start' },
  { type: 'disconnected', loggedOut: true },
  { type: 'disconnect-failed', loggedOut: true },
  { type: 'files-start' },
  { type: 'files-page', page: { files: [], next: null } },
  { type: 'files-failed', problem: { kind: 'network' } },
  { type: 'session-ended' },
  { type: 'memori', state: { kind: 'ready', name: 'memori' } },
  { type: 'open-start', id: 1, title: 'a.pdf', total: 10 },
  { type: 'open-progress', id: 1, received: 5 },
  { type: 'opened', id: 1, opened: opened('a.pdf', { kind: 'pdf', type: 'application/pdf' }) },
  { type: 'open-failed', id: 1, problem: { kind: 'network' } },
  { type: 'open-cancelled', id: 1 },
  { type: 'viewer-closed' },
  { type: 'closed' },
];

describe('My Cloud’s first step (#698)', () => {
  it('is unavailable without the server’s settings, whatever is kept', () => {
    for (const saved of [false, true])
      expect(initialMyCloudState({ mode: 'unavailable' }, saved)).toEqual({ saved, view: { step: 'unavailable' } });
  });

  it('is the introduction with nothing kept, and the unlock form with a kept session, live or fake', () => {
    for (const connection of [LIVE, { mode: 'fake' } as const]) {
      expect(initialMyCloudState(connection, false).view).toEqual({ step: 'intro', notice: null });
      expect(initialMyCloudState(connection, true).view).toEqual({
        step: 'unlock',
        busy: false,
        problem: null,
        notice: null,
      });
    }
  });

  it('never leaves unavailable', () => {
    const unavailable = initialMyCloudState({ mode: 'unavailable' }, false);
    for (const event of ALL_EVENTS) expect(myCloudReducer(unavailable, event)).toBe(unavailable);
  });
});

describe('connecting by QR code (#698)', () => {
  it('starts from the introduction and from the unlock form (Forgot your passphrase?), waiting for a code', () => {
    expect(qr).toEqual({ saved: false, view: { step: 'qr', link: null } });
    expect(run(unlock, { type: 'connect' })).toEqual({ saved: true, view: { step: 'qr', link: null } });
  });

  it('shows each new link Telegram gives, replacing the last', () => {
    const first = run(qr, { type: 'qr', link: 'tg://login?token=a' });
    expect(first.view).toEqual({ step: 'qr', link: 'tg://login?token=a' });
    expect(run(first, { type: 'qr', link: 'tg://login?token=b' }).view).toEqual({
      step: 'qr',
      link: 'tg://login?token=b',
    });
  });

  it('asks for the cloud password, again after a wrong one, and waits while Telegram checks it', () => {
    expect(password.view).toEqual({ step: 'password', hint: 'pet', retry: false, busy: false });
    const sent = run(password, { type: 'password-sent' });
    expect(sent.view).toEqual({ step: 'password', hint: 'pet', retry: false, busy: true });
    expect(run(sent, { type: 'ask-password', hint: 'pet', retry: true }).view).toEqual({
      step: 'password',
      hint: 'pet',
      retry: true,
      busy: false,
    });
  });

  it('goes on to the passphrase once signed in, from the code or the password', () => {
    expect(passphrase.view).toEqual({ step: 'passphrase', busy: false, problem: null });
    expect(run(password, { type: 'password-sent' }, { type: 'signed-in' }).view).toEqual(passphrase.view);
  });

  it('goes back to the start, saying so, when the sign-in fails or Telegram’s client doesn’t load', () => {
    expect(run(qr, { type: 'sign-in-failed' }).view).toEqual({ step: 'intro', notice: 'sign-in-failed' });
    expect(run(password, { type: 'sign-in-failed' }).view).toEqual({ step: 'intro', notice: 'sign-in-failed' });
    expect(run(qr, { type: 'load-failed' }).view).toEqual({ step: 'intro', notice: 'load-failed' });
    // With a kept session, the start is the unlock form.
    expect(run(unlock, { type: 'connect' }, { type: 'load-failed' }).view).toEqual({
      step: 'unlock',
      busy: false,
      problem: null,
      notice: 'load-failed',
    });
  });

  it('cancels from the code, the password and the passphrase, back to the start, quietly', () => {
    for (const state of [qr, password, passphrase]) expect(run(state, { type: 'cancel' })).toEqual(intro);
    expect(run(unlock, { type: 'connect' }, { type: 'cancel' })).toEqual(unlock);
  });

  it('doesn’t cancel while the passphrase is locking and saving', () => {
    const saving = run(passphrase, { type: 'save-start' });
    expect(run(saving, { type: 'cancel' })).toBe(saving);
  });
});

describe('choosing a passphrase (#698)', () => {
  it('waits while locking and saving, then is connected with a kept session', () => {
    const saving = run(passphrase, { type: 'save-start' });
    expect(saving.view).toEqual({ step: 'passphrase', busy: true, problem: null });
    expect(connected).toEqual({
      saved: true,
      view: { step: 'connected', busy: false, files: FIRST_FILES, open: FIRST_OPEN },
    });
  });

  it('says why saving failed, and lets the person try again', () => {
    for (const problem of ['unauthenticated', 'unavailable', 'passphrase', 'failed'] as const) {
      const failed = run(passphrase, { type: 'save-start' }, { type: 'save-failed', problem });
      expect(failed).toEqual({ saved: false, view: { step: 'passphrase', busy: false, problem } });
      expect(run(failed, { type: 'save-start' }).view).toEqual({ step: 'passphrase', busy: true, problem: null });
    }
  });
});

describe('unlocking (#698)', () => {
  it('waits while unlocking, then is connected', () => {
    const unlocking = run(unlock, { type: 'unlock-start' });
    expect(unlocking.view).toEqual({ step: 'unlock', busy: true, problem: null, notice: null });
    expect(run(unlocking, { type: 'unlocked' })).toEqual({
      saved: true,
      view: { step: 'connected', busy: false, files: FIRST_FILES, open: FIRST_OPEN },
    });
  });

  it('stays on the form with the problem the person can act on', () => {
    for (const problem of [
      'wrong-passphrase',
      'rate-limited',
      'network',
      'unauthenticated',
      'unavailable',
      'failed',
      'load-failed',
    ] as const)
      expect(run(unlock, { type: 'unlock-start' }, { type: 'unlock-failed', problem })).toEqual({
        saved: true,
        view: { step: 'unlock', busy: false, problem, notice: null },
      });
  });

  it('goes back to the introduction when nothing is kept any more, or the session ended', () => {
    expect(run(unlock, { type: 'unlock-start' }, { type: 'unlock-failed', problem: 'none' })).toEqual(intro);
    expect(run(unlock, { type: 'unlock-start' }, { type: 'unlock-failed', problem: 'ended' })).toEqual({
      saved: false,
      view: { step: 'intro', notice: 'ended' },
    });
  });

  it('clears an old problem and notice as a new try starts', () => {
    const failed = run(unlock, { type: 'unlock-start' }, { type: 'unlock-failed', problem: 'network' });
    expect(run(failed, { type: 'unlock-start' }).view).toEqual({
      step: 'unlock',
      busy: true,
      problem: null,
      notice: null,
    });
  });

  it('doesn’t start a QR sign-in while unlocking', () => {
    const unlocking = run(unlock, { type: 'unlock-start' });
    expect(run(unlocking, { type: 'connect' })).toBe(unlocking);
  });
});

describe('connected (#698)', () => {
  it('locks back to the unlock form, saying it is locked', () => {
    expect(run(connected, { type: 'lock' })).toEqual({
      saved: true,
      view: { step: 'unlock', busy: false, problem: null, notice: 'locked' },
    });
  });

  it('disconnects to the introduction, saying whether Telegram ended the session', () => {
    const disconnecting = run(connected, { type: 'disconnect-start' });
    expect(disconnecting.view).toEqual({
      step: 'connected',
      busy: true,
      files: { ...FIRST_FILES, loading: false },
      open: FIRST_OPEN,
    });
    expect(run(disconnecting, { type: 'lock' })).toBe(disconnecting);
    expect(run(disconnecting, { type: 'disconnected', loggedOut: true })).toEqual({
      saved: false,
      view: { step: 'intro', notice: 'disconnected' },
    });
    expect(run(disconnecting, { type: 'disconnected', loggedOut: false })).toEqual({
      saved: false,
      view: { step: 'intro', notice: 'disconnected-here' },
    });
  });

  it('says when the copy couldn’t be deleted, and finishes once a retry deletes it', () => {
    const failed = run(connected, { type: 'disconnect-start' }, { type: 'disconnect-failed', loggedOut: true });
    expect(failed).toEqual({ saved: true, view: { step: 'disconnect-failed', loggedOut: true, busy: false } });
    const retrying = run(failed, { type: 'disconnect-start' });
    expect(retrying.view).toEqual({ step: 'disconnect-failed', loggedOut: true, busy: true });
    expect(run(retrying, { type: 'disconnect-failed', loggedOut: true }).view).toEqual(failed.view);
    expect(run(retrying, { type: 'disconnected', loggedOut: true }).view).toEqual({
      step: 'intro',
      notice: 'disconnected',
    });
  });
});

/** A file with `id`, as Telegram's adapter gives it. */
function file(id: number): CloudFile {
  return {
    id,
    name: `file-${String(id)}.pdf`,
    size: id * 100,
    mime: 'application/pdf',
    kind: 'pdf',
    date: '2026-12-14T09:05:00Z',
  };
}

/** `count` files from `top` down, as a page holds them, newest first. */
function files(top: number, count: number): CloudFile[] {
  return Array.from({ length: count }, (_, index) => file(top - index));
}

/** The files state of `state`, which must be connected. */
function filesOf(state: MyCloudState): FilesState {
  if (state.view.step !== 'connected') throw new Error(`not connected: ${state.view.step}`);
  return state.view.files;
}

const page = (list: CloudFile[], next: number | null): MyCloudEvent => ({
  type: 'files-page',
  page: { files: list, next } satisfies FilesPage,
});

describe('the files (#699)', () => {
  it('opens a connection reading its first page, which is neither listed nor empty yet', () => {
    expect(filesOf(connected)).toEqual({ files: [], next: null, loaded: false, loading: true, problem: null });
    expect(canReadMore(filesOf(connected))).toBe(false);
  });

  it('lists a page, then adds the next one after it, newest first, and stops at the end', () => {
    const first = run(connected, { type: 'files-start' }, page(files(120, 50), 71));
    expect(filesOf(first)).toMatchObject({ next: 71, loaded: true, loading: false, problem: null });
    expect(filesOf(first).files.map((f) => f.id)[0]).toBe(120);
    expect(canReadMore(filesOf(first))).toBe(true);
    const loadingMore = run(first, { type: 'files-start' });
    expect(filesOf(loadingMore).loading).toBe(true);
    expect(canReadMore(filesOf(loadingMore))).toBe(false);
    const second = run(loadingMore, page(files(70, 50), 21));
    const last = run(second, { type: 'files-start' }, page(files(20, 20), null));
    const ids = filesOf(last).files.map((f) => f.id);
    expect(ids).toHaveLength(120);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    expect(filesOf(last).next).toBeNull();
    expect(canReadMore(filesOf(last))).toBe(false);
  });

  it('lists a file only once when a page repeats it, or holds it twice', () => {
    const first = run(connected, page(files(10, 5), 6));
    const twice = run(first, { type: 'files-start' }, page([file(6), file(6), file(7), file(5)], null));
    expect(filesOf(twice).files.map((f) => f.id)).toEqual([10, 9, 8, 7, 6, 5]);
  });

  it('is empty once a last page holds no file', () => {
    expect(filesOf(run(connected, page([], null)))).toEqual({
      files: [],
      next: null,
      loaded: true,
      loading: false,
      problem: null,
    });
  });

  it('keeps what is listed when a read fails, says why, and clears the problem when it reads again', () => {
    const first = run(connected, page(files(60, 50), 10));
    for (const problem of [{ kind: 'network' }, { kind: 'flood', waitSeconds: 90 }] as const) {
      const failed = run(first, { type: 'files-start' }, { type: 'files-failed', problem });
      expect(filesOf(failed)).toMatchObject({ problem, loading: false, next: 10 });
      expect(filesOf(failed).files).toHaveLength(50);
      expect(canReadMore(filesOf(failed))).toBe(false);
      expect(filesOf(run(failed, { type: 'files-start' }))).toMatchObject({ problem: null, loading: true });
    }
  });

  it('fails a first page with nothing listed', () => {
    const failed = run(connected, { type: 'files-failed', problem: { kind: 'network' } });
    expect(filesOf(failed)).toMatchObject({ files: [], loaded: false, loading: false, problem: { kind: 'network' } });
  });

  it('goes back to the introduction, the copy deleted, when Telegram ended the session', () => {
    expect(run(connected, { type: 'session-ended' })).toEqual({
      saved: false,
      view: { step: 'intro', notice: 'ended' },
    });
  });

  it('drops the list when locked, even while a page is read, and a late page changes nothing', () => {
    const listed = run(connected, page(files(10, 10), 1), { type: 'files-start' });
    const locked = run(listed, { type: 'lock' });
    expect(locked).toEqual({ saved: true, view: { step: 'unlock', busy: false, problem: null, notice: 'locked' } });
    expect(run(locked, page(files(1, 1), null))).toBe(locked);
    expect(run(locked, { type: 'files-failed', problem: { kind: 'network' } })).toBe(locked);
  });

  it('stops the reading when disconnecting: a late page or failure isn’t taken, and reading can’t start', () => {
    const disconnecting = run(connected, { type: 'disconnect-start' });
    expect(run(disconnecting, page(files(3, 3), null))).toBe(disconnecting);
    expect(run(disconnecting, { type: 'files-failed', problem: { kind: 'network' } })).toBe(disconnecting);
    expect(run(disconnecting, { type: 'files-start' })).toBe(disconnecting);
    expect(run(disconnecting, { type: 'session-ended' })).toBe(disconnecting);
  });

  it('takes no page it didn’t ask for', () => {
    const listed = run(connected, page(files(10, 10), 1));
    expect(run(listed, page(files(1, 1), null))).toBe(listed);
  });
});

/** The opening state of `state`, which must be connected. */
function openOf(state: MyCloudState): OpenState {
  if (state.view.step !== 'connected') throw new Error(`not connected: ${state.view.step}`);
  return state.view.open;
}

const ready = run(connected, { type: 'memori', state: { kind: 'ready', name: 'Documents' } });
const savingOne = run(ready, { type: 'open-start', id: 4, title: 'Plan.pdf', total: 200 });

describe('opening files (#700)', () => {
  it('looks up the folder as a connection opens, and takes what the browser says', () => {
    expect(openOf(connected)).toEqual({ memori: { kind: 'checking' }, saving: null, note: null, viewing: null });
    for (const memori of [
      { kind: 'unsupported' },
      { kind: 'none' },
      { kind: 'needs-permission', name: 'Documents' },
      { kind: 'ready', name: 'Documents' },
    ] as const)
      expect(openOf(run(connected, { type: 'memori', state: memori })).memori).toEqual(memori);
  });

  it('saves one file at a time, with its progress, and starts no other meanwhile', () => {
    expect(openOf(savingOne).saving).toEqual({ id: 4, title: 'Plan.pdf', received: 0, total: 200 });
    const half = run(savingOne, { type: 'open-progress', id: 4, received: 100 });
    expect(openOf(half).saving?.received).toBe(100);
    expect(run(half, { type: 'open-start', id: 5, title: 'b.pdf', total: 1 })).toBe(half);
    expect(run(half, { type: 'open-progress', id: 5, received: 1 })).toBe(half);
  });

  it('shows a file the browser can show in the viewer, titled by its name in the list', () => {
    const shown = run(savingOne, {
      type: 'opened',
      id: 4,
      opened: opened('Plan.pdf', { kind: 'pdf', type: 'application/pdf' }),
    });
    expect(openOf(shown)).toMatchObject({
      saving: null,
      note: null,
      viewing: { id: 4, title: 'Plan.pdf', opened: { name: 'Plan.pdf', preview: { kind: 'pdf' } } },
    });
    expect(run(shown, { type: 'open-start', id: 5, title: 'b.pdf', total: 1 })).toBe(shown);
    expect(openOf(run(shown, { type: 'viewer-closed' })).viewing).toBeNull();
  });

  it('says on its row where a file went that the browser can’t show, or that is empty', () => {
    for (const [file, note] of [
      [opened('a_b.zip', null), { name: 'a_b.zip', where: 'memori', fromCopy: false, empty: false }],
      [opened('a.zip', null, { fromCopy: true }), { name: 'a.zip', where: 'memori', fromCopy: true, empty: false }],
      [opened('e.txt', null, { empty: true }), { name: 'e.txt', where: 'memori', fromCopy: false, empty: true }],
      [
        opened('d.zip', null, { where: 'download' }),
        { name: 'd.zip', where: 'download', fromCopy: false, empty: false },
      ],
    ] as const) {
      const done = run(savingOne, { type: 'opened', id: 4, opened: file });
      expect(openOf(done)).toMatchObject({ saving: null, viewing: null, note: { id: 4, kind: 'saved', ...note } });
    }
  });

  it('says on its row why a file didn’t open, also before saving started (the picker closed)', () => {
    const failed = run(savingOne, { type: 'open-failed', id: 4, problem: { kind: 'not-found' } });
    expect(openOf(failed)).toMatchObject({
      saving: null,
      note: { id: 4, kind: 'problem', problem: { kind: 'not-found' } },
    });
    const noFolder = run(ready, { type: 'open-failed', id: 9, problem: { kind: 'no-folder' } });
    expect(openOf(noFolder).note).toEqual({ id: 9, kind: 'problem', problem: { kind: 'no-folder' } });
    // Another file's failure while one is saved isn't taken.
    expect(run(savingOne, { type: 'open-failed', id: 5, problem: { kind: 'network' } })).toBe(savingOne);
    // A new start clears the last note.
    expect(openOf(run(noFolder, { type: 'open-start', id: 9, title: 'x', total: 1 })).note).toBeNull();
  });

  it('puts a cancelled file’s row back as it was', () => {
    const cancelled = run(savingOne, { type: 'open-cancelled', id: 4 });
    expect(openOf(cancelled)).toEqual(openOf(ready));
    expect(run(ready, { type: 'open-cancelled', id: 4 })).toBe(ready);
  });

  it('takes no late file once it is locked, disconnecting or the session ended', () => {
    const late = { type: 'opened', id: 4, opened: opened('Plan.pdf', null) } as const;
    const locked = run(savingOne, { type: 'lock' });
    expect(locked.view.step).toBe('unlock');
    expect(run(locked, late)).toBe(locked);
    const disconnecting = run(savingOne, { type: 'disconnect-start' });
    expect(openOf(disconnecting).saving).toBeNull();
    expect(run(disconnecting, late)).toBe(disconnecting);
    expect(run(disconnecting, { type: 'open-start', id: 1, title: 'a', total: 1 })).toBe(disconnecting);
    expect(run(savingOne, { type: 'session-ended' })).toEqual({
      saved: false,
      view: { step: 'intro', notice: 'ended' },
    });
  });

  it('gives the progress in whole percent, and none for an empty file', () => {
    expect(savingPercent({ id: 1, title: 'a', received: 0, total: 3 })).toBe(0);
    expect(savingPercent({ id: 1, title: 'a', received: 2, total: 3 })).toBe(66);
    expect(savingPercent({ id: 1, title: 'a', received: 5, total: 3 })).toBe(100);
    expect(savingPercent({ id: 1, title: 'a', received: 0, total: 0 })).toBeNull();
  });
});

describe('leaving the page (#698)', () => {
  it('goes back to the start from a sign-in, the passphrase or a connection, as the connection closes', () => {
    for (const state of [qr, password, passphrase]) expect(run(state, { type: 'closed' })).toEqual(intro);
    expect(run(connected, { type: 'closed' })).toEqual(home(true));
  });

  it('lets go of an unlock under way, so the form is ready when the page comes back', () => {
    expect(run(unlock, { type: 'unlock-start' }, { type: 'closed' })).toEqual(unlock);
  });

  it('changes nothing on the start itself', () => {
    for (const state of [intro, unlock]) expect(run(state, { type: 'closed' })).toBe(state);
  });
});

describe('late answers (#698)', () => {
  /** The events each step takes; every other one is a late answer and changes nothing. */
  const TAKES: Record<MyCloudView['step'], MyCloudEvent['type'][]> = {
    unavailable: [],
    intro: ['connect'],
    qr: ['qr', 'ask-password', 'signed-in', 'sign-in-failed', 'load-failed', 'cancel', 'closed'],
    password: ['ask-password', 'password-sent', 'signed-in', 'sign-in-failed', 'cancel', 'closed'],
    passphrase: ['save-start', 'saved', 'save-failed', 'cancel', 'closed'],
    unlock: ['connect', 'unlock-start', 'unlocked', 'unlock-failed'],
    connected: [
      'lock',
      'disconnect-start',
      'disconnected',
      'disconnect-failed',
      'files-start',
      'files-page',
      'files-failed',
      'session-ended',
      'memori',
      'open-start',
      'open-failed',
      'closed',
    ],
    'disconnect-failed': ['disconnect-start', 'disconnected', 'disconnect-failed'],
  };
  const failed = run(connected, { type: 'disconnect-failed', loggedOut: false });

  it('ignores every event that doesn’t belong to the step', () => {
    for (const state of [intro, qr, password, passphrase, unlock, connected, failed])
      for (const event of ALL_EVENTS)
        if (!TAKES[state.view.step].includes(event.type))
          expect(myCloudReducer(state, event), `${state.view.step} ${event.type}`).toBe(state);
  });
});

/** The start for `saved`, as the machine draws it. */
function home(saved: boolean): MyCloudState {
  return saved ? { saved, view: { step: 'unlock', busy: false, problem: null, notice: null } } : intro;
}
