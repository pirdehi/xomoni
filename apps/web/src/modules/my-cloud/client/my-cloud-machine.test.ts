import { describe, expect, it } from 'vitest';
import type { CloudFile, FilesPage } from '../domain/files';
import { uploadMaxBytes } from '../domain/upload';
import type { OpenedFile } from '../application/open-file';
import {
  FIRST_FILES,
  FIRST_OPEN,
  type FilesState,
  type OpenState,
  type MyCloudEvent,
  type MyCloudState,
  type MyCloudView,
  type UploadAdded,
  type UploadItem,
  canReadMore,
  initialMyCloudState,
  myCloudReducer,
  savingPercent,
  uploadPending,
  uploadPercent,
  uploadRefusal,
  uploadRetryable,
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
  { type: 'uploads-added', items: [{ id: 1, name: 'a.txt', size: 3, refusal: null }] },
  { type: 'upload-refused', id: 1, refusal: { reason: 'empty' } },
  { type: 'upload-start', id: 1 },
  { type: 'upload-progress', id: 1, sent: 2 },
  { type: 'upload-sent', id: 1, file: { id: 7, name: 'a.txt', size: 3, mime: '', kind: 'text', date: '' } },
  { type: 'upload-failed', id: 1, failure: { kind: 'network' } },
  { type: 'upload-cancelled', id: 1 },
  { type: 'upload-retry', id: 1 },
  { type: 'uploads-cleared' },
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
      view: { step: 'connected', busy: false, files: FIRST_FILES, open: FIRST_OPEN, uploads: [] },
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
      view: { step: 'connected', busy: false, files: FIRST_FILES, open: FIRST_OPEN, uploads: [] },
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
      uploads: [],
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

describe('uploading (#701)', () => {
  /** A file chosen to upload: `id`, named `name`, of `size` bytes, refused at once with `refusal`. */
  const pick = (id: number, name = `file-${String(id)}.txt`, size = 100, refusal: UploadAdded['refusal'] = null) => ({
    id,
    name,
    size,
    refusal,
  });
  /** A file as Telegram lists it once sent. */
  const sentFile = (id: number, name = 'file-1.txt'): CloudFile => ({
    id,
    name,
    size: 100,
    mime: 'text/plain',
    kind: 'text',
    date: '2026-12-14T10:00:00Z',
  });
  const uploadsOf = (state: MyCloudState): readonly UploadItem[] =>
    state.view.step === 'connected' ? state.view.uploads : [];
  const filesOf = (state: MyCloudState): readonly CloudFile[] =>
    state.view.step === 'connected' ? state.view.files.files : [];
  const statusOf = (state: MyCloudState, id: number) => uploadsOf(state).find((item) => item.id === id)?.status;
  const two = run(connected, { type: 'uploads-added', items: [pick(1), pick(2)] });
  const sending = run(two, { type: 'upload-start', id: 1 });

  it('adds the chosen files in order, each waiting its turn or refused at once, and nothing for no file', () => {
    const added = run(two, {
      type: 'uploads-added',
      items: [pick(3, 'empty.txt', 0, { reason: 'empty' }), pick(4, 'Photos', 0, { reason: 'folder' })],
    });
    expect(uploadsOf(added)).toEqual([
      { id: 1, name: 'file-1.txt', size: 100, sent: 0, tries: 1, status: { kind: 'waiting' } },
      { id: 2, name: 'file-2.txt', size: 100, sent: 0, tries: 1, status: { kind: 'waiting' } },
      {
        id: 3,
        name: 'empty.txt',
        size: 0,
        sent: 0,
        tries: 1,
        status: { kind: 'refused', refusal: { reason: 'empty' } },
      },
      { id: 4, name: 'Photos', size: 0, sent: 0, tries: 1, status: { kind: 'refused', refusal: { reason: 'folder' } } },
    ]);
    expect(run(connected, { type: 'uploads-added', items: [] })).toBe(connected);
  });

  it('sends a file with its progress, then puts it at the top of the list, and only there', () => {
    const listed = run(sending, { type: 'files-page', page: { files: [sentFile(5, 'old.pdf')], next: null } });
    const half = run(listed, { type: 'upload-progress', id: 1, sent: 50 });
    expect(uploadsOf(half)[0]).toMatchObject({ sent: 50, status: { kind: 'sending' } });
    expect(uploadPercent(uploadsOf(half)[0] as UploadItem)).toBe(50);
    expect(uploadsOf(run(half, { type: 'upload-progress', id: 1, sent: 500 }))[0]?.sent).toBe(100);
    expect(uploadsOf(run(half, { type: 'upload-progress', id: 1, sent: -1 }))[0]?.sent).toBe(0);
    const sent = run(half, { type: 'upload-sent', id: 1, file: sentFile(9) });
    expect(uploadsOf(sent)[0]).toMatchObject({ sent: 100, status: { kind: 'sent', fileId: 9 } });
    expect(filesOf(sent).map((file) => file.id)).toEqual([9, 5]);
    // A page that lists the sent file again doesn't list it twice, nor does a file sent again under the same id.
    const again = run(sent, { type: 'upload-start', id: 2 }, { type: 'upload-sent', id: 2, file: sentFile(5) });
    expect(filesOf(again).map((file) => file.id)).toEqual([5, 9]);
  });

  it('takes progress, a result or a refusal only for the file being sent', () => {
    expect(run(two, { type: 'upload-progress', id: 1, sent: 5 })).toBe(two);
    expect(run(two, { type: 'upload-sent', id: 1, file: sentFile(9) })).toBe(two);
    expect(run(two, { type: 'upload-failed', id: 1, failure: { kind: 'network' } })).toBe(two);
    expect(run(sending, { type: 'upload-start', id: 1 })).toBe(sending);
    expect(run(sending, { type: 'upload-progress', id: 3, sent: 5 })).toBe(sending);
    const refused = run(sending, { type: 'upload-refused', id: 1, refusal: { reason: 'too-large', premium: false } });
    expect(statusOf(refused, 1)).toEqual({ kind: 'refused', refusal: { reason: 'too-large', premium: false } });
    expect(run(refused, { type: 'upload-refused', id: 1, refusal: { reason: 'empty' } })).toBe(refused);
  });

  it('says why a file failed, and sends it again on Try again only when that can help', () => {
    const broke = run(
      sending,
      { type: 'upload-progress', id: 1, sent: 60 },
      { type: 'upload-failed', id: 1, failure: { kind: 'network' } },
    );
    expect(uploadsOf(broke)[0]).toMatchObject({ sent: 60, status: { kind: 'failed', failure: { kind: 'network' } } });
    expect(filesOf(broke)).toEqual([]);
    const again = run(broke, { type: 'upload-retry', id: 1 });
    expect(uploadsOf(again)[0]).toMatchObject({ sent: 0, tries: 2, status: { kind: 'waiting' } });
    expect(run(again, { type: 'upload-retry', id: 1 })).toBe(again);
    const flood = run(sending, { type: 'upload-failed', id: 1, failure: { kind: 'flood', waitSeconds: 90 } });
    expect(statusOf(run(flood, { type: 'upload-retry', id: 1 }), 1)).toEqual({ kind: 'waiting' });
    for (const failure of [{ kind: 'refused' }, { kind: 'unreadable' }] as const) {
      const failed = run(sending, { type: 'upload-failed', id: 1, failure });
      expect(run(failed, { type: 'upload-retry', id: 1 })).toBe(failed);
    }
    expect(run(two, { type: 'upload-retry', id: 2 })).toBe(two);
  });

  it('cancels a file being sent or waiting, and a late progress or result of it changes nothing', () => {
    const stopped = run(sending, { type: 'upload-progress', id: 1, sent: 30 }, { type: 'upload-cancelled', id: 1 });
    expect(uploadsOf(stopped)[0]).toMatchObject({ sent: 0, status: { kind: 'cancelled' } });
    expect(run(stopped, { type: 'upload-sent', id: 1, file: sentFile(9) })).toBe(stopped);
    expect(run(stopped, { type: 'upload-progress', id: 1, sent: 60 })).toBe(stopped);
    expect(run(stopped, { type: 'upload-cancelled', id: 1 })).toBe(stopped);
    expect(filesOf(stopped)).toEqual([]);
    expect(statusOf(run(two, { type: 'upload-cancelled', id: 2 }), 2)).toEqual({ kind: 'cancelled' });
  });

  it('clears the files that are done and keeps those on their way', () => {
    const done = run(sending, { type: 'upload-sent', id: 1, file: sentFile(9) });
    const cleared = run(done, { type: 'uploads-cleared' });
    expect(uploadsOf(cleared).map((item) => item.id)).toEqual([2]);
    expect(filesOf(cleared).map((file) => file.id)).toEqual([9]);
    expect(run(two, { type: 'uploads-cleared' })).toBe(two);
  });

  it('cancels what is on its way when disconnecting, and takes nothing more; lock and an ended session drop it all', () => {
    const done = run(sending, { type: 'upload-sent', id: 1, file: sentFile(9) }, { type: 'upload-start', id: 2 });
    const disconnecting = run(done, { type: 'disconnect-start' });
    expect(uploadsOf(disconnecting).map((item) => item.status.kind)).toEqual(['sent', 'cancelled']);
    expect(run(disconnecting, { type: 'upload-sent', id: 2, file: sentFile(10) })).toBe(disconnecting);
    expect(run(disconnecting, { type: 'uploads-added', items: [pick(3)] })).toBe(disconnecting);
    expect(run(disconnecting, { type: 'uploads-cleared' })).toBe(disconnecting);
    expect(run(sending, { type: 'lock' })).toEqual({
      saved: true,
      view: { step: 'unlock', busy: false, problem: null, notice: 'locked' },
    });
    expect(run(sending, { type: 'session-ended' })).toEqual({ saved: false, view: { step: 'intro', notice: 'ended' } });
  });

  it('refuses before a byte is sent an empty file, or one over the account’s limit as far as it is known', () => {
    const free = uploadMaxBytes(false);
    const premium = uploadMaxBytes(true);
    expect(uploadRefusal(0, false)).toEqual({ reason: 'empty' });
    expect(uploadRefusal(0, null)).toEqual({ reason: 'empty' });
    expect(uploadRefusal(1, false)).toBeNull();
    expect(uploadRefusal(free, false)).toBeNull();
    expect(uploadRefusal(free + 1, false)).toEqual({ reason: 'too-large', premium: false });
    expect(uploadRefusal(free + 1, true)).toBeNull();
    expect(uploadRefusal(premium + 1, true)).toEqual({ reason: 'too-large', premium: true });
    // Not known yet: only what no account takes is refused, said with both limits; the rest waits for the account.
    expect(uploadRefusal(free + 1, null)).toBeNull();
    expect(uploadRefusal(premium + 1, null)).toEqual({ reason: 'too-large', premium: false });
  });

  it('says which files are on their way, which failures Try again can help, and the progress in whole percent', () => {
    const item = (status: UploadItem['status'], sent = 0, size = 3): UploadItem => ({
      id: 1,
      name: 'a',
      size,
      sent,
      tries: 1,
      status,
    });
    expect(uploadPending(item({ kind: 'waiting' }))).toBe(true);
    expect(uploadPending(item({ kind: 'sending' }))).toBe(true);
    for (const status of [
      { kind: 'sent', fileId: 1 },
      { kind: 'refused', refusal: { reason: 'empty' } },
      { kind: 'failed', failure: { kind: 'network' } },
      { kind: 'cancelled' },
    ] as const)
      expect(uploadPending(item(status))).toBe(false);
    expect(uploadRetryable({ kind: 'network' })).toBe(true);
    expect(uploadRetryable({ kind: 'flood', waitSeconds: 5 })).toBe(true);
    expect(uploadRetryable({ kind: 'refused' })).toBe(false);
    expect(uploadRetryable({ kind: 'unreadable' })).toBe(false);
    expect(uploadPercent(item({ kind: 'sending' }, 2, 3))).toBe(66);
    expect(uploadPercent(item({ kind: 'sending' }, 0, 0))).toBe(0);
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
      'uploads-added',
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
