// @vitest-environment happy-dom
// Cloud's page (#698, #700, #701, #702): every step drawn, every way through it and back, every error said, the
// focus on each step's heading, uploads only once connected, a drop that misses never leaving the page, folders made,
// filled, opened, renamed and deleted, and nothing invented or kept: Telegram, the lock and the server are the fakes in
// test/fakes/my-cloud.ts.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FAKE_SESSION,
  bytes,
  download,
  fakeCloud,
  fakeConnector,
  fakeDevice,
  fakeFolder,
  fakeLock,
  fakeVault,
  savedIn,
  upload,
} from '@test/fakes/my-cloud';
import { type CloudFile, ListFilesError } from '../domain/files';
import { EMPTY_FOLDER_INDEX, FolderError, readFolderIndex, writeFolderIndex } from '../domain/folders';
import type { MyCloudConnection } from '../domain/settings';
import { FIRST_OPEN, type UploadItem } from '../client/my-cloud-machine';
import type { MyCloudServices } from '../client/use-my-cloud';
import { myCloudServices } from '../client/services';
import { forgetMyCloudSession, openMyCloudSession, saveMyCloudSession } from '../server/actions';
import { MyCloudPlace, statusText } from './my-cloud';
import {
  CONNECTED,
  DISCONNECT_DIALOG,
  DISCONNECT_FAILED,
  FILES,
  FOLDERS,
  FOLDER_DIALOG,
  INTRO,
  MEMORI,
  NOTICES,
  NOT_AFFILIATED,
  OPEN,
  PASSPHRASE,
  PASSPHRASE_PROBLEMS,
  PASSWORD,
  QR,
  SAVE_PROBLEMS,
  UNAVAILABLE,
  UNLOCK,
  UNLOCK_PROBLEMS,
  UPLOAD,
} from './my-cloud-content';

vi.mock('../server/actions', () => ({
  saveMyCloudSession: vi.fn(),
  openMyCloudSession: vi.fn(),
  forgetMyCloudSession: vi.fn(),
}));
vi.mock('../client/services', () => ({ myCloudServices: vi.fn() }));

const USER = 'user-ana';
const PASS = 'correct horse battery';
const LINK = 'tg://login?token=AQIDBAUGBwgJ';
const LIVE: MyCloudConnection = { mode: 'live', apiId: 12345, apiHash: 'a'.repeat(32) };

/** The folders of a connected view in these tests: read, and none (#702). */
const NO_FOLDERS = {
  folders: { kind: 'ready', index: EMPTY_FOLDER_INDEX },
  inFolder: null,
  folderWork: null,
} as const;

/**
 * Renders the page with fakes; with `saved`, the vault keeps an envelope the fake lock made with `PASS`. The `memori`
 * folder is the fake's, none chosen yet unless `folder` says otherwise.
 */
async function setup({
  saved = false,
  connection = LIVE,
  folder = {},
}: { saved?: boolean; connection?: MyCloudConnection; folder?: Parameters<typeof fakeFolder>[0] } = {}) {
  const telegram = fakeConnector();
  const lock = fakeLock();
  const envelope = saved ? await lock.lock(FAKE_SESSION, PASS, USER) : null;
  lock.lock.mockClear();
  const { vault, state } = fakeVault(envelope);
  const memori = fakeFolder(folder);
  const device = fakeDevice();
  const services = {
    loadConnector: vi.fn(() => Promise.resolve<typeof telegram.connector | null>(telegram.connector)),
    lock,
    vault,
    folder: memori.folder,
    device: device.device,
  } satisfies MyCloudServices;
  const view = render(<MyCloudPlace connection={connection} userId={USER} saved={saved} services={services} />);
  return { ...view, telegram, lock, vault, state, services, memori, device };
}

const heading = (name: string) => screen.findByRole('heading', { level: 2, name });
const button = (name: string) => screen.findByRole('button', { name });

/** Waits for the step's heading to take the focus. */
async function focusedOn(name: string) {
  const h = await heading(name);
  await waitFor(() => expect(h).toHaveFocus());
}

/** Connects through the QR code (no cloud password) and returns the signed-in cloud. */
async function signIn(page: Awaited<ReturnType<typeof setup>>) {
  await userEvent.click(await button(INTRO.connect));
  await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
  const cloud = fakeCloud();
  act(() => page.telegram.finish(cloud));
  await heading(PASSPHRASE.heading);
  return cloud;
}

/** Types and submits a passphrase and its confirmation. */
async function choose(passphrase: string, confirm: string = passphrase) {
  if (passphrase) await userEvent.type(screen.getByLabelText(PASSPHRASE.label), passphrase);
  if (confirm) await userEvent.type(screen.getByLabelText(PASSPHRASE.confirmLabel), confirm);
  await userEvent.click(screen.getByRole('button', { name: PASSPHRASE.submit }));
}

/** Connects all the way: QR, passphrase, saved. */
async function connect(page: Awaited<ReturnType<typeof setup>>) {
  const cloud = await signIn(page);
  await choose(PASS);
  await heading(CONNECTED.heading);
  return cloud;
}

/** Types and submits the unlock form. */
async function unlockWith(passphrase: string) {
  await userEvent.type(screen.getByLabelText(UNLOCK.label), passphrase);
  await userEvent.click(screen.getByRole('button', { name: UNLOCK.submit }));
}

const console$ = { log: vi.spyOn(console, 'log'), error: vi.spyOn(console, 'error'), warn: vi.spyOn(console, 'warn') };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('Cloud before it is set up (#698)', () => {
  it('says calmly that it isn’t available yet, and offers nothing to do', async () => {
    const page = await setup({ connection: { mode: 'unavailable' } });
    expect(screen.getByRole('heading', { level: 1, name: 'Cloud' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: UNAVAILABLE.heading })).toBeInTheDocument();
    expect(screen.getByText(UNAVAILABLE.text)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(page.services.loadConnector).not.toHaveBeenCalled();
  });
});

describe('Cloud’s introduction (#698)', () => {
  it('says what Cloud is, what Xomoni keeps and never keeps, that it isn’t Telegram, and offers Connect Telegram', async () => {
    const { container } = await setup();
    expect(screen.getByRole('heading', { level: 2, name: INTRO.heading })).toBeInTheDocument();
    expect(screen.getByText(INTRO.lead)).toBeInTheDocument();
    const keeps = screen.getByRole('list', { name: INTRO.keepsHeading });
    expect(
      within(keeps)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(INTRO.keeps);
    expect(screen.getByText(NOT_AFFILIATED)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: INTRO.connect })).toBeInTheDocument();
    // No unlock form, no files, nothing made up.
    expect(screen.queryByLabelText(UNLOCK.label)).not.toBeInTheDocument();
    expect(container.querySelectorAll('input, table, time, img')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/\d/);
  });

  it('doesn’t take the focus on arrival', async () => {
    await setup();
    expect(screen.getByRole('heading', { level: 2, name: INTRO.heading })).not.toHaveFocus();
  });
});

describe('connecting by QR code (#698)', () => {
  it('loads Telegram’s client, waits for a code, then shows it with the steps, and the focus on its heading', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await focusedOn(QR.heading);
    expect(page.services.loadConnector).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('my-cloud-status')).toHaveTextContent(QR.waiting);
    expect(screen.queryByRole('img', { name: QR.label })).not.toBeInTheDocument();
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    act(() => page.telegram.qr(LINK));
    const code = await screen.findByRole('img', { name: QR.label });
    expect(code.tagName.toLowerCase()).toBe('svg');
    expect(screen.getByTestId('my-cloud-status')).toHaveTextContent(QR.ready);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(QR.steps);
    expect(screen.getByText(QR.refreshes)).toBeInTheDocument();
    expect(screen.getByText(NOT_AFFILIATED)).toBeInTheDocument();
  });

  it('offers the code’s own login link for a phone, which can’t scan its own screen, and follows each new link', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    // No link before Telegram gives one.
    expect(screen.queryByRole('link', { name: QR.onThisPhone })).not.toBeInTheDocument();
    act(() => page.telegram.qr(LINK));
    expect(await screen.findByRole('link', { name: QR.onThisPhone })).toHaveAttribute('href', LINK);
    act(() => page.telegram.qr(`${LINK}-next`));
    await waitFor(() =>
      expect(screen.getByRole('link', { name: QR.onThisPhone })).toHaveAttribute('href', `${LINK}-next`),
    );
  });

  it('draws the new code when Telegram replaces the link', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    act(() => page.telegram.qr(LINK));
    const before = (await screen.findByRole('img', { name: QR.label })).querySelector('path')?.getAttribute('d');
    act(() => page.telegram.qr(`${LINK}-next`));
    await waitFor(() =>
      expect(screen.getByRole('img', { name: QR.label }).querySelector('path')?.getAttribute('d')).not.toBe(before),
    );
  });

  it('cancels: the sign-in stops, nothing is saved, and the introduction comes back with the focus', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    const { signal } = page.telegram.handlers();
    await userEvent.click(await button('Cancel'));
    await focusedOn(INTRO.heading);
    expect(signal.aborted).toBe(true);
    expect(page.vault.save).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('a late code or sign-in after cancelling changes nothing, and the late session is ended', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    const { onQr } = page.telegram.handlers();
    await userEvent.click(await button('Cancel'));
    await heading(INTRO.heading);
    act(() => onQr(LINK, new Date()));
    expect(screen.queryByRole('img', { name: QR.label })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: INTRO.heading })).toBeInTheDocument();
  });

  it('says so when the sign-in fails, and Connect Telegram tries again', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    act(() => page.telegram.fail());
    expect(await screen.findByText(NOTICES['sign-in-failed'])).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await heading(QR.heading);
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalledTimes(2));
  });

  it('says so when Telegram’s client doesn’t load, and loads it again on the next try', async () => {
    const page = await setup();
    page.services.loadConnector.mockResolvedValueOnce(null);
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    expect(await screen.findByText(NOTICES['load-failed'])).toBeInTheDocument();
    page.services.loadConnector.mockRejectedValueOnce(new Error('chunk failed'));
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.services.loadConnector).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(NOTICES['load-failed'])).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalledTimes(1));
    // Loaded once, it is kept for the page's life.
    await userEvent.click(await button('Cancel'));
    await userEvent.click(await button(INTRO.connect));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalledTimes(2));
    expect(page.services.loadConnector).toHaveBeenCalledTimes(3);
  });
});

describe('the cloud password (#698)', () => {
  it('asks for it with Telegram’s hint, says it goes only to Telegram, and sends it there', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    let answer: Promise<string> = Promise.resolve('');
    act(() => {
      answer = page.telegram.askPassword('my cat');
    });
    await focusedOn(PASSWORD.heading);
    expect(screen.getByText(PASSWORD.onlyTelegram)).toBeInTheDocument();
    expect(screen.getByText(PASSWORD.hint('my cat'))).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(PASSWORD.label), 'tg-secret');
    await userEvent.click(screen.getByRole('button', { name: PASSWORD.submit }));
    await expect(answer).resolves.toBe('tg-secret');
    expect(await button(PASSWORD.busy)).toBeDisabled();
    expect(screen.getByTestId('my-cloud-status')).toHaveTextContent(PASSWORD.checking);
    // The password went to Telegram alone.
    for (const spy of [page.vault.save, page.vault.open, page.lock.lock])
      expect(JSON.stringify(spy.mock.calls)).not.toContain('tg-secret');
  });

  it('shows no hint when Telegram has none, and asks again after a wrong password', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    act(() => void page.telegram.askPassword(null));
    await heading(PASSWORD.heading);
    expect(screen.queryByText(/Telegram’s hint/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(PASSWORD.label), 'nope');
    await userEvent.click(screen.getByRole('button', { name: PASSWORD.submit }));
    act(() => void page.telegram.askPassword(null, true));
    expect(await screen.findByRole('alert')).toHaveTextContent(PASSWORD.wrong);
    expect(screen.getByLabelText(PASSWORD.label)).toHaveValue('');
  });

  it('refuses an empty password without sending it', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    const sent = vi.fn();
    act(() => void page.telegram.askPassword(null).then(sent, () => undefined));
    await userEvent.click(await button(PASSWORD.submit));
    expect(screen.getByText(PASSWORD.empty)).toBeInTheDocument();
    expect(screen.getByLabelText(PASSWORD.label)).toHaveAttribute('aria-invalid', 'true');
    expect(sent).not.toHaveBeenCalled();
  });

  it('cancels: the wait for the password is refused, and the introduction comes back', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    let answer: Promise<string> = Promise.resolve('');
    act(() => {
      answer = page.telegram.askPassword(null);
    });
    await userEvent.click(await button('Cancel'));
    await expect(answer).rejects.toMatchObject({ name: 'AbortError' });
    await focusedOn(INTRO.heading);
  });
});

describe('choosing a passphrase (#698)', () => {
  it('explains the passphrase, locks the session with it and saves only the envelope, then is connected', async () => {
    const page = await setup();
    await signIn(page);
    await focusedOn(PASSPHRASE.heading);
    for (const line of PASSPHRASE.why) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByText(PASSPHRASE.rule)).toBeInTheDocument();
    await choose(PASS);
    await focusedOn(CONNECTED.heading);
    expect(page.lock.lock).toHaveBeenCalledWith(FAKE_SESSION, PASS, USER);
    expect(page.vault.save).toHaveBeenCalledWith('envelope-1');
    await waitFor(() => expect(screen.getByTestId('my-cloud-status')).toHaveTextContent(FILES.empty));
  });

  it('says how long it must be, and saves nothing', async () => {
    const page = await setup();
    await signIn(page);
    await choose('short');
    expect(screen.getByText(PASSPHRASE_PROBLEMS['too-short'])).toBeInTheDocument();
    expect(screen.getByLabelText(PASSPHRASE.label)).toHaveAttribute('aria-invalid', 'true');
    expect(page.lock.lock).not.toHaveBeenCalled();
    expect(page.vault.save).not.toHaveBeenCalled();
  });

  it('says when the confirmation doesn’t match, and saves nothing until it does', async () => {
    const page = await setup();
    await signIn(page);
    await choose(PASS, `${PASS}!`);
    expect(screen.getByText(PASSPHRASE.mismatch)).toBeInTheDocument();
    expect(page.vault.save).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText(PASSPHRASE.confirmLabel));
    await userEvent.type(screen.getByLabelText(PASSPHRASE.confirmLabel), PASS);
    await userEvent.click(screen.getByRole('button', { name: PASSPHRASE.submit }));
    await heading(CONNECTED.heading);
    expect(page.vault.save).toHaveBeenCalledTimes(1);
  });

  it('says it couldn’t save, keeps the words, and saves on the next try', async () => {
    const page = await setup();
    await signIn(page);
    page.vault.save.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await choose(PASS);
    expect(await screen.findByRole('alert')).toHaveTextContent(SAVE_PROBLEMS.failed);
    expect(screen.getByLabelText(PASSPHRASE.label)).toHaveValue(PASS);
    await userEvent.click(screen.getByRole('button', { name: PASSPHRASE.submit }));
    await heading(CONNECTED.heading);
    expect(page.vault.save).toHaveBeenCalledTimes(2);
  });

  it('says when the Xomoni sign-in ended, or Cloud is unavailable on the server', async () => {
    for (const error of ['unauthenticated', 'unavailable'] as const) {
      const page = await setup();
      await signIn(page);
      page.vault.save.mockResolvedValueOnce({ ok: false, error });
      await choose(PASS);
      expect(await screen.findByRole('alert')).toHaveTextContent(SAVE_PROBLEMS[error]);
      page.unmount();
    }
  });

  it('waits while locking and saving, with Cancel off', async () => {
    const page = await setup();
    await signIn(page);
    let release: () => void = () => undefined;
    page.vault.save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true });
        }),
    );
    await choose(PASS);
    expect(await button(PASSPHRASE.busy)).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByTestId('my-cloud-status')).toHaveTextContent(PASSPHRASE.saving);
    act(() => release());
    await heading(CONNECTED.heading);
  });

  it('cancels: the session never kept is ended at Telegram, and nothing is saved', async () => {
    const page = await setup();
    const cloud = await signIn(page);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await focusedOn(INTRO.heading);
    expect(cloud.logOut).toHaveBeenCalledTimes(1);
    expect(page.vault.save).not.toHaveBeenCalled();
  });
});

describe('unlocking a kept session (#698)', () => {
  it('shows the unlock form, not the introduction, and opens with the passphrase', async () => {
    const page = await setup({ saved: true });
    expect(screen.getByRole('heading', { level: 2, name: UNLOCK.heading })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: INTRO.connect })).not.toBeInTheDocument();
    expect(screen.getByText(UNLOCK.text)).toBeInTheDocument();
    await unlockWith(PASS);
    await focusedOn(CONNECTED.heading);
    expect(page.vault.open).toHaveBeenCalledTimes(1);
    expect(page.lock.unlock).toHaveBeenCalledWith('envelope-1', PASS, USER);
    expect(page.telegram.connector.resume).toHaveBeenCalledWith(FAKE_SESSION);
    expect(page.telegram.connector.signInWithQr).not.toHaveBeenCalled();
  });

  it('says a wrong passphrase doesn’t open it, clears the field, stays locked, and the right one opens it', async () => {
    const page = await setup({ saved: true });
    await unlockWith('not my passphrase');
    expect(await screen.findByRole('alert')).toHaveTextContent(UNLOCK_PROBLEMS['wrong-passphrase']);
    expect(screen.getByLabelText(UNLOCK.label)).toHaveValue('');
    expect(page.telegram.connector.resume).not.toHaveBeenCalled();
    await unlockWith(PASS);
    await heading(CONNECTED.heading);
  });

  it('refuses an empty passphrase without asking the server', async () => {
    const page = await setup({ saved: true });
    await userEvent.click(screen.getByRole('button', { name: UNLOCK.submit }));
    expect(screen.getByText(UNLOCK.empty)).toBeInTheDocument();
    expect(page.vault.open).not.toHaveBeenCalled();
  });

  it('says each problem it can act on, and stays on the form', async () => {
    const cases = [
      ['rate-limited', UNLOCK_PROBLEMS['rate-limited']],
      ['unauthenticated', UNLOCK_PROBLEMS.unauthenticated],
      ['unavailable', UNLOCK_PROBLEMS.unavailable],
      ['failed', UNLOCK_PROBLEMS.failed],
    ] as const;
    for (const [error, message] of cases) {
      const page = await setup({ saved: true });
      page.vault.open.mockResolvedValueOnce({ ok: false, error });
      await unlockWith(PASS);
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.getByRole('heading', { level: 2, name: UNLOCK.heading })).toBeInTheDocument();
      page.unmount();
    }
    expect(UNLOCK_PROBLEMS['rate-limited']).toContain('10 times in the last hour');
  });

  it('says Telegram can’t be reached and keeps the copy; trying again connects', async () => {
    const page = await setup({ saved: true });
    page.telegram.resumeWith({ ok: false, failure: 'network' });
    await unlockWith(PASS);
    expect(await screen.findByRole('alert')).toHaveTextContent(UNLOCK_PROBLEMS.network);
    expect(page.vault.forget).not.toHaveBeenCalled();
    page.telegram.resumeWith({ ok: true, cloud: fakeCloud() });
    await unlockWith(PASS);
    await heading(CONNECTED.heading);
  });

  it('deletes the copy of a session ended in Telegram, says so, and offers to connect again', async () => {
    const page = await setup({ saved: true });
    page.telegram.resumeWith({ ok: false, failure: 'session-ended' });
    await unlockWith(PASS);
    await focusedOn(INTRO.heading);
    expect(screen.getByText(NOTICES.ended)).toBeInTheDocument();
    expect(page.vault.forget).toHaveBeenCalledTimes(1);
    expect(page.state.envelope).toBeNull();
    expect(screen.getByRole('button', { name: INTRO.connect })).toBeInTheDocument();
  });

  it('deletes a copy the server can’t read, the same way', async () => {
    const page = await setup({ saved: true });
    page.vault.open.mockResolvedValueOnce({ ok: false, error: 'unreadable' });
    await unlockWith(PASS);
    expect(await screen.findByText(NOTICES.ended)).toBeInTheDocument();
    expect(page.vault.forget).toHaveBeenCalledTimes(1);
  });

  it('shows the introduction when the copy is gone (deleted from another device)', async () => {
    const page = await setup({ saved: true });
    page.vault.open.mockResolvedValueOnce({ ok: false, error: 'none' });
    await unlockWith(PASS);
    await focusedOn(INTRO.heading);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says so when Telegram’s client doesn’t load', async () => {
    const page = await setup({ saved: true });
    page.services.loadConnector.mockResolvedValueOnce(null);
    await unlockWith(PASS);
    expect(await screen.findByRole('alert')).toHaveTextContent(UNLOCK_PROBLEMS['load-failed']);
    expect(page.vault.open).not.toHaveBeenCalled();
  });

  it('waits while unlocking', async () => {
    const page = await setup({ saved: true });
    let release: () => void = () => undefined;
    page.vault.open.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: false, error: 'failed' });
        }),
    );
    await unlockWith(PASS);
    expect(await button(UNLOCK.busy)).toBeDisabled();
    expect(screen.getByTestId('my-cloud-status')).toHaveTextContent(UNLOCK.unlocking);
    act(() => release());
    expect(await screen.findByRole('alert')).toHaveTextContent(UNLOCK_PROBLEMS.failed);
  });

  it('Forgot your passphrase? connects again by QR, and the new session replaces the kept one', async () => {
    const page = await setup({ saved: true });
    expect(screen.getByText(UNLOCK.forgotNote)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: UNLOCK.forgot }));
    await focusedOn(QR.heading);
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    act(() => page.telegram.finish(fakeCloud('new-session')));
    await heading(PASSPHRASE.heading);
    await choose('a brand new passphrase');
    await heading(CONNECTED.heading);
    expect(page.lock.lock).toHaveBeenCalledWith('new-session', 'a brand new passphrase', USER);
    expect(page.state.envelope).toBe('envelope-2');
  });

  it('cancelling the new QR sign-in goes back to the unlock form', async () => {
    const page = await setup({ saved: true });
    await userEvent.click(screen.getByRole('button', { name: UNLOCK.forgot }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    await userEvent.click(await button('Cancel'));
    await focusedOn(UNLOCK.heading);
  });
});

describe('connected (#698)', () => {
  it('says it is connected, reads the files, and with none says so without inventing any', async () => {
    const page = await setup();
    const cloud = await connect(page);
    expect(screen.getByText(CONNECTED.text)).toBeInTheDocument();
    const files = screen.getByRole('region', { name: FILES.heading });
    expect(await within(files).findByText(FILES.empty)).toBeInTheDocument();
    expect(cloud.listFiles).toHaveBeenCalledExactlyOnceWith(null);
    expect(files.querySelectorAll('li, table, img, time, a')).toHaveLength(0);
    expect(files.textContent).not.toMatch(/\d/);
    expect(within(files).queryByRole('button', { name: FILES.more })).not.toBeInTheDocument();
  });

  it('lists the files it read once unlocked, with Show more while more follow', async () => {
    const page = await setup({ saved: true });
    const cloud = fakeCloud();
    cloud.listFiles.mockResolvedValueOnce({
      files: [
        { id: 3, name: 'plan.pdf', size: 2048, mime: 'application/pdf', kind: 'pdf', date: '2026-12-14T09:05:00Z' },
      ],
      next: 3,
    });
    page.telegram.resumeWith({ ok: true, cloud });
    await unlockWith(PASS);
    const list = await screen.findByRole('list', { name: FILES.heading });
    expect(within(list).getByText('plan.pdf')).toBeInTheDocument();
    cloud.listFiles.mockResolvedValueOnce({ files: [], next: null });
    await userEvent.click(screen.getByRole('button', { name: FILES.more }));
    expect(await screen.findByText(FILES.end)).toBeInTheDocument();
    expect(cloud.listFiles).toHaveBeenLastCalledWith(3);
    expect(screen.getByTestId('my-cloud-status')).toHaveTextContent(FILES.listed(1, true));
  });

  it('when reading the files finds the session ended in Telegram, deletes the copy and offers to connect again', async () => {
    const page = await setup({ saved: true });
    const cloud = fakeCloud();
    cloud.listFiles.mockRejectedValueOnce(new ListFilesError({ kind: 'session-ended' }));
    page.telegram.resumeWith({ ok: true, cloud });
    await unlockWith(PASS);
    await focusedOn(INTRO.heading);
    expect(screen.getByText(NOTICES.ended)).toBeInTheDocument();
    expect(page.vault.forget).toHaveBeenCalledTimes(1);
    expect(page.state.envelope).toBeNull();
    expect(screen.getByRole('button', { name: INTRO.connect })).toBeInTheDocument();
  });

  it('Lock closes the connection, keeps the session, and asks for the passphrase again', async () => {
    const page = await setup();
    const cloud = await connect(page);
    await userEvent.click(screen.getByRole('button', { name: CONNECTED.lock }));
    await focusedOn(UNLOCK.heading);
    expect(screen.getByText(NOTICES.locked)).toBeInTheDocument();
    expect(cloud.close).toHaveBeenCalledTimes(1);
    expect(cloud.logOut).not.toHaveBeenCalled();
    expect(page.vault.forget).not.toHaveBeenCalled();
    await unlockWith(PASS);
    await heading(CONNECTED.heading);
  });

  it('Disconnect asks first; Cancel and Escape keep everything', async () => {
    const page = await setup();
    const cloud = await connect(page);
    await userEvent.click(screen.getByRole('button', { name: CONNECTED.disconnect }));
    const dialog = await screen.findByRole('dialog', { name: DISCONNECT_DIALOG.title });
    expect(within(dialog).getByText(DISCONNECT_DIALOG.text)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: DISCONNECT_DIALOG.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await userEvent.click(await button(CONNECTED.disconnect));
    await screen.findByRole('dialog', { name: DISCONNECT_DIALOG.title });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await heading(CONNECTED.heading)).toBeInTheDocument();
    expect(cloud.logOut).not.toHaveBeenCalled();
    expect(page.vault.forget).not.toHaveBeenCalled();
  });

  it('Disconnect ends the session at Telegram, deletes the copy, and shows the introduction', async () => {
    const page = await setup();
    const cloud = await connect(page);
    await userEvent.click(screen.getByRole('button', { name: CONNECTED.disconnect }));
    const dialog = await screen.findByRole('dialog', { name: DISCONNECT_DIALOG.title });
    await userEvent.click(within(dialog).getByRole('button', { name: DISCONNECT_DIALOG.confirm }));
    expect(await screen.findByText(NOTICES.disconnected)).toBeInTheDocument();
    expect(cloud.logOut).toHaveBeenCalledTimes(1);
    expect(page.vault.forget).toHaveBeenCalledTimes(1);
    expect(page.state.envelope).toBeNull();
    expect(await button(INTRO.connect)).toBeInTheDocument();
  });

  it('still deletes the copy when Telegram can’t be told, and says how to end the session there', async () => {
    const page = await setup();
    const cloud = await connect(page);
    cloud.logOut.mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: CONNECTED.disconnect }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: DISCONNECT_DIALOG.confirm }),
    );
    expect(await screen.findByText(NOTICES['disconnected-here'])).toBeInTheDocument();
    expect(cloud.close).toHaveBeenCalledTimes(1);
    expect(page.vault.forget).toHaveBeenCalledTimes(1);
  });

  it('says it couldn’t finish when the copy can’t be deleted, which stays until a later try deletes it', async () => {
    const page = await setup();
    await connect(page);
    page.vault.forget.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await userEvent.click(screen.getByRole('button', { name: CONNECTED.disconnect }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: DISCONNECT_DIALOG.confirm }),
    );
    await focusedOn(DISCONNECT_FAILED.heading);
    expect(screen.getByRole('alert')).toHaveTextContent(DISCONNECT_FAILED.loggedOut);
    expect(page.state.envelope).toBe('envelope-1');
    await userEvent.click(screen.getByRole('button', { name: DISCONNECT_FAILED.retry }));
    expect(await screen.findByText(NOTICES.disconnected)).toBeInTheDocument();
    expect(page.state.envelope).toBeNull();
  });

  it('says when neither Telegram nor the server could be reached', async () => {
    const page = await setup();
    const cloud = await connect(page);
    cloud.logOut.mockRejectedValueOnce(new Error('offline'));
    page.vault.forget.mockResolvedValue({ ok: false, error: 'failed' });
    await userEvent.click(screen.getByRole('button', { name: CONNECTED.disconnect }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: DISCONNECT_DIALOG.confirm }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(DISCONNECT_FAILED.notLoggedOut);
    await userEvent.click(screen.getByRole('button', { name: DISCONNECT_FAILED.retry }));
    await waitFor(() => expect(page.vault.forget).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent(DISCONNECT_FAILED.notLoggedOut);
    page.vault.forget.mockResolvedValue({ ok: true });
    await userEvent.click(screen.getByRole('button', { name: DISCONNECT_FAILED.retry }));
    expect(await screen.findByText(NOTICES['disconnected-here'])).toBeInTheDocument();
  });
});

describe('what Cloud keeps, and leaving it (#698)', () => {
  it('keeps nothing in the browser’s storage and logs nothing of the passphrase or session', async () => {
    const page = await setup();
    await connect(page);
    await userEvent.click(screen.getByRole('button', { name: CONNECTED.lock }));
    await unlockWith(PASS);
    await heading(CONNECTED.heading);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
    const logged = JSON.stringify([console$.log.mock.calls, console$.error.mock.calls, console$.warn.mock.calls]);
    expect(logged).not.toContain(PASS);
    expect(logged).not.toContain(FAKE_SESSION);
    // The page's own text holds neither.
    expect(document.body.textContent).not.toContain(PASS);
    expect(document.body.textContent).not.toContain(FAKE_SESSION);
  });

  it('closes the connection when the page goes, without ending a kept session', async () => {
    const page = await setup();
    const cloud = await connect(page);
    page.unmount();
    expect(cloud.close).toHaveBeenCalledTimes(1);
    expect(cloud.logOut).not.toHaveBeenCalled();
  });

  it('ends a session never kept when the page goes', async () => {
    const page = await setup();
    const cloud = await signIn(page);
    page.unmount();
    expect(cloud.logOut).toHaveBeenCalledTimes(1);
  });

  it('stops a running sign-in when the page goes', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    const { signal } = page.telegram.handlers();
    page.unmount();
    expect(signal.aborted).toBe(true);
  });

  it('closes the connection and asks for the passphrase again when the page is hidden (back-forward cache)', async () => {
    const page = await setup();
    const cloud = await connect(page);
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(await heading(UNLOCK.heading)).toBeInTheDocument();
    expect(cloud.close).toHaveBeenCalledTimes(1);
  });

  it('lets go of a session that opens after the page was hidden', async () => {
    const page = await setup({ saved: true });
    const cloud = fakeCloud();
    let release: () => void = () => undefined;
    page.telegram.connector.resume.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, cloud });
        }),
    );
    await unlockWith(PASS);
    await waitFor(() => expect(page.telegram.connector.resume).toHaveBeenCalled());
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    act(() => release());
    await waitFor(() => expect(cloud.close).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('heading', { name: CONNECTED.heading })).not.toBeInTheDocument();
  });

  it('ends a session that signs in after the person cancelled', async () => {
    const page = await setup();
    await userEvent.click(screen.getByRole('button', { name: INTRO.connect }));
    await waitFor(() => expect(page.telegram.connector.signInWithQr).toHaveBeenCalled());
    const late = fakeCloud();
    // Telegram answers just as the person cancels: the connector resolves instead of rejecting.
    page.telegram.connector.signInWithQr.mockImplementationOnce(() => Promise.resolve(late));
    await userEvent.click(await button('Cancel'));
    await userEvent.click(await button(INTRO.connect));
    await userEvent.click(await button('Cancel'));
    await waitFor(() => expect(late.logOut).toHaveBeenCalledTimes(1));
    expect(await heading(INTRO.heading)).toBeInTheDocument();
  });
});

describe('the page’s own services (#698)', () => {
  it('reach the server through the three Server Actions, and Telegram for the server’s connection', async () => {
    const telegram = fakeConnector();
    const lock = fakeLock();
    vi.mocked(myCloudServices).mockImplementation((_connection, vault) => ({
      loadConnector: () => Promise.resolve(telegram.connector),
      lock,
      vault,
      folder: fakeFolder().folder,
      device: fakeDevice().device,
    }));
    vi.mocked(saveMyCloudSession).mockResolvedValue({ ok: true });
    vi.mocked(openMyCloudSession).mockResolvedValue({ ok: false, error: 'rate-limited' });
    vi.mocked(forgetMyCloudSession).mockResolvedValue({ ok: true });
    render(<MyCloudPlace connection={{ mode: 'fake' }} userId={USER} saved />);
    expect(myCloudServices).toHaveBeenCalledWith(
      { mode: 'fake' },
      { save: saveMyCloudSession, open: openMyCloudSession, forget: forgetMyCloudSession },
    );
    await unlockWith(PASS);
    expect(await screen.findByRole('alert')).toHaveTextContent(UNLOCK_PROBLEMS['rate-limited']);
    expect(openMyCloudSession).toHaveBeenCalledWith();
  });
});

describe('the live region (#698)', () => {
  it('says what is happening on each step, and nothing where the step says it all', () => {
    expect(statusText({ step: 'unavailable' })).toBe('');
    expect(statusText({ step: 'intro', notice: null })).toBe('');
    expect(statusText({ step: 'qr', link: null })).toBe(QR.waiting);
    expect(statusText({ step: 'qr', link: LINK })).toBe(QR.ready);
    expect(statusText({ step: 'password', hint: null, retry: false, busy: false })).toBe('');
    expect(statusText({ step: 'password', hint: null, retry: false, busy: true })).toBe(PASSWORD.checking);
    expect(statusText({ step: 'passphrase', busy: false, problem: null })).toBe('');
    expect(statusText({ step: 'passphrase', busy: true, problem: null })).toBe(PASSPHRASE.saving);
    expect(statusText({ step: 'unlock', busy: false, problem: null, notice: null })).toBe('');
    expect(statusText({ step: 'unlock', busy: true, problem: null, notice: null })).toBe(UNLOCK.unlocking);
    const open = FIRST_OPEN;
    const uploads = [] as const;
    const reading = { files: [], next: null, loaded: false, loading: true, problem: null, lastPage: [] };
    expect(statusText({ step: 'connected', busy: false, files: reading, open, uploads, ...NO_FOLDERS })).toBe(
      `${CONNECTED.status} ${FILES.loading}`,
    );
    expect(statusText({ step: 'connected', busy: true, files: reading, open, uploads, ...NO_FOLDERS })).toBe(
      CONNECTED.disconnecting,
    );
    const failed = { ...reading, loading: false, problem: { kind: 'network' } } as const;
    expect(statusText({ step: 'connected', busy: false, files: failed, open, uploads, ...NO_FOLDERS })).toBe(
      CONNECTED.status,
    );
    const empty = { ...reading, loading: false, loaded: true };
    expect(statusText({ step: 'connected', busy: false, files: empty, open, uploads, ...NO_FOLDERS })).toBe(
      FILES.empty,
    );
    const one = { ...empty, files: [{ id: 1, name: 'a', size: 1, mime: '', kind: 'other', date: '' }] } as const;
    expect(
      statusText({ step: 'connected', busy: false, files: { ...one, next: 1 }, open, uploads, ...NO_FOLDERS }),
    ).toBe(FILES.listed(1, false));
    expect(
      statusText({ step: 'connected', busy: false, files: { ...one, loading: true }, open, uploads, ...NO_FOLDERS }),
    ).toBe(FILES.loadingMore);
    expect(statusText({ step: 'disconnect-failed', loggedOut: true, busy: false })).toBe('');
  });
});

describe('the live region while a file opens (#700)', () => {
  const files = { files: [], next: null, loaded: true, loading: false, problem: null, lastPage: [] };
  const uploads = [] as const;
  it('follows the save in steps of ten, says the file opened, and leaves a row’s note to the row', () => {
    const saving = { id: 1, title: 'Plan.pdf', received: 47, total: 100 };
    expect(
      statusText({ step: 'connected', busy: false, files, open: { ...FIRST_OPEN, saving }, uploads, ...NO_FOLDERS }),
    ).toBe(OPEN.savingStatus('Plan.pdf', 40));
    expect(
      statusText({
        step: 'connected',
        busy: false,
        files,
        open: { ...FIRST_OPEN, saving: { ...saving, total: 0 } },
        uploads,
        ...NO_FOLDERS,
      }),
    ).toBe(OPEN.savingStatus('Plan.pdf', 0));
    const viewing = {
      id: 1,
      title: 'Plan.pdf',
      opened: {
        name: 'Plan.pdf',
        file: new File(['x'], 'Plan.pdf'),
        where: 'memori',
        folderRefused: false,
        fromCopy: false,
        empty: false,
        preview: { kind: 'pdf', type: 'application/pdf' },
      },
    } as const;
    expect(
      statusText({ step: 'connected', busy: false, files, open: { ...FIRST_OPEN, viewing }, uploads, ...NO_FOLDERS }),
    ).toBe(OPEN.opened('Plan.pdf'));
    const note = { id: 1, kind: 'problem', problem: { kind: 'not-found' } } as const;
    expect(
      statusText({ step: 'connected', busy: false, files, open: { ...FIRST_OPEN, note }, uploads, ...NO_FOLDERS }),
    ).toBe('');
  });
});

describe('opening a file on the page (#700)', () => {
  const PDF = {
    id: 31,
    name: 'Plan.pdf',
    size: 8,
    mime: 'application/pdf',
    kind: 'pdf',
    date: '2026-12-14T09:05:00Z',
  } as const;

  beforeEach(() => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:https://xomoni.test/1'), revokeObjectURL: vi.fn() }),
    );
  });

  it('chooses the folder on the first Open, saves the file, shows it, and gives the focus back to its Open', async () => {
    const page = await setup({ saved: true });
    const cloud = fakeCloud();
    cloud.listFiles.mockResolvedValueOnce({ files: [PDF], next: null });
    cloud.downloadFile.mockImplementation(download([bytes('%PDF'), bytes('-1.7')]));
    page.telegram.resumeWith({ ok: true, cloud });
    await unlockWith(PASS);
    expect(await screen.findByText(MEMORI.none)).toBeInTheDocument();
    const open = await screen.findByRole('button', { name: OPEN.label('Plan.pdf') });
    await waitFor(() => expect(open).not.toHaveAttribute('aria-disabled'));
    await userEvent.click(open);
    expect(page.memori.folder.choose).toHaveBeenCalledTimes(1);
    const viewer = await screen.findByRole('dialog', { name: 'Plan.pdf' });
    expect(within(viewer).getByTitle('Plan.pdf (PDF)')).toBeInTheDocument();
    expect(within(viewer).getByText('Saved to memori/Plan.pdf')).toBeInTheDocument();
    expect(screen.getByText('Files open from your memori folder.')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: OPEN.label('Plan.pdf') })).toHaveFocus());
    expect(await page.memori.files.get('Plan.pdf')?.text()).toBe('%PDF-1.7');
  });
});

describe('the live region while a file is sent (#701)', () => {
  const files = { files: [], next: null, loaded: true, loading: false, problem: null, lastPage: [] };
  const sending: UploadItem = { id: 1, name: 'a.txt', size: 100, sent: 47, tries: 1, status: { kind: 'sending' } };
  const waiting: UploadItem = { ...sending, id: 2, name: 'b.txt', sent: 0, status: { kind: 'waiting' } };

  it('follows the file being sent in steps of ten, after a file being saved, and says the files once none is', () => {
    const view = { step: 'connected', busy: false, files, open: FIRST_OPEN, ...NO_FOLDERS } as const;
    expect(statusText({ ...view, uploads: [waiting, sending] })).toBe(UPLOAD.sendingStatus('a.txt', 40));
    const saving = { id: 9, title: 'Plan.pdf', received: 0, total: 10 };
    expect(statusText({ ...view, open: { ...FIRST_OPEN, saving }, uploads: [sending] })).toBe(
      OPEN.savingStatus('Plan.pdf', 0),
    );
    expect(statusText({ ...view, uploads: [waiting] })).toBe(FILES.empty);
    expect(statusText({ ...view, busy: true, uploads: [sending] })).toBe(CONNECTED.disconnecting);
  });
});

describe('uploading on the page (#701)', () => {
  /** The page unlocked onto `cloud`, its Saved Messages holding `Plan.pdf`. */
  async function connectedPage(cloud = fakeCloud()) {
    const page = await setup({ saved: true });
    cloud.listFiles.mockResolvedValueOnce({
      files: [{ id: 3, name: 'Plan.pdf', size: 8, mime: 'application/pdf', kind: 'pdf', date: '2026-12-14T09:05:00Z' }],
      next: null,
    });
    page.telegram.resumeWith({ ok: true, cloud });
    await unlockWith(PASS);
    await heading(CONNECTED.heading);
    await screen.findByText('Plan.pdf');
    return { ...page, cloud };
  }

  /** Chooses `files` with *Upload files*. */
  function choose(container: HTMLElement, ...files: File[]) {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file picker');
    fireEvent.change(input, { target: { files } });
  }

  it('sends a chosen file to Telegram, lists it at the top, and says so', async () => {
    const page = await connectedPage();
    const notes = new File(['the brand notes'], 'notes.txt', { type: 'text/plain' });
    choose(page.container, notes);
    await waitFor(() => expect(screen.getByRole('log')).toHaveTextContent(UPLOAD.result('notes.txt', UPLOAD.sent)));
    expect(page.cloud.uploadFile).toHaveBeenCalledExactlyOnceWith(notes, 'notes.txt', expect.anything());
    const files = screen.getByRole('list', { name: FILES.heading });
    expect(
      within(files)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([expect.stringContaining('notes.txt'), expect.stringContaining('Plan.pdf')]);
  });

  it('when Telegram ended the session while a file was sent, deletes the copy and offers to connect again', async () => {
    const cloud = fakeCloud();
    cloud.uploadFile.mockImplementationOnce(upload({ failure: { kind: 'session-ended' } }));
    const page = await connectedPage(cloud);
    choose(page.container, new File(['x'], 'notes.txt'));
    expect(await heading(INTRO.heading)).toBeInTheDocument();
    expect(screen.getByText(NOTICES.ended)).toBeInTheDocument();
    expect(page.state.envelope).toBeNull();
  });

  it('offers no upload while locked, and a file dropped on the page there is stopped and sent nowhere', async () => {
    const page = await setup({ saved: true });
    await heading(UNLOCK.heading);
    expect(screen.queryByRole('button', { name: UPLOAD.button })).not.toBeInTheDocument();
    expect(page.container.querySelector('input[type="file"]')).toBeNull();
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], dropEffect: 'copy' } });
    screen.getByRole('heading', { level: 2, name: UNLOCK.heading }).dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(page.services.loadConnector).not.toHaveBeenCalled();
  });

  it('stops a drop that misses on every step, the introduction too', async () => {
    await setup();
    await heading(INTRO.heading);
    const over = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(over, 'dataTransfer', { value: { types: ['Files'], dropEffect: 'copy' } });
    screen.getByRole('heading', { level: 1 }).dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
  });
});

describe('folders on the page (#702)', () => {
  const PLAN: CloudFile = {
    id: 3,
    name: 'Plan.pdf',
    size: 8,
    mime: 'application/pdf',
    kind: 'pdf',
    date: '2026-12-14T09:05:00Z',
  };
  const NOTES: CloudFile = { ...PLAN, id: 4, name: 'Notes.txt', mime: 'text/plain', kind: 'text' };

  /** The page unlocked onto `cloud`, its Saved Messages holding Notes.txt and Plan.pdf. */
  async function connectedPage(cloud = fakeCloud()) {
    const page = await setup({ saved: true });
    savedIn(cloud).files = [NOTES, PLAN];
    cloud.listFiles.mockResolvedValueOnce({ files: [NOTES, PLAN], next: null });
    page.telegram.resumeWith({ ok: true, cloud });
    await unlockWith(PASS);
    await heading(CONNECTED.heading);
    await screen.findByRole('button', { name: FOLDERS.new });
    return { ...page, cloud };
  }

  /** The folders the index in `cloud`'s Saved Messages holds now. */
  function stored(cloud: ReturnType<typeof fakeCloud>) {
    const text = savedIn(cloud).index?.text;
    const read = text ? readFolderIndex(text) : null;
    return read?.kind === 'index' ? read.index.folders : [];
  }

  const folderStatus = () => screen.getByTestId('my-cloud-folder-status');
  const topLevel = () =>
    within(screen.getByRole('list', { name: FILES.heading }))
      .getAllByRole('listitem')
      .map((row) => within(row).getByText(/\.(pdf|txt)$/).textContent);

  it('makes a folder, moves a file into it, opens it, uploads into it, renames it and deletes it', async () => {
    const page = await connectedPage();
    const { cloud } = page;
    expect(screen.getByText(FOLDERS.none)).toBeInTheDocument();
    expect(topLevel()).toEqual(['Notes.txt', 'Plan.pdf']);
    // New folder.
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.new }));
    await userEvent.type(screen.getByRole('textbox', { name: FOLDER_DIALOG.name }), 'Invoices{Enter}');
    await waitFor(() => expect(folderStatus()).toHaveTextContent('Folder Invoices made.'));
    expect(stored(cloud).map((folder) => folder.name)).toEqual(['Invoices']);
    // Move to.
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.moveLabel('Plan.pdf') }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Invoices' }));
    await waitFor(() => expect(folderStatus()).toHaveTextContent('Plan.pdf moved to Invoices.'));
    expect(topLevel()).toEqual(['Notes.txt']);
    expect(stored(cloud)[0]?.files).toEqual([3]);
    // Open it: its file, from its id.
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.row('Invoices', 1) }));
    const files = await screen.findByRole('list', { name: 'Invoices' });
    await waitFor(() => expect(within(files).getByText('Plan.pdf')).toBeInTheDocument());
    expect(cloud.filesById).toHaveBeenCalledExactlyOnceWith([3]);
    await waitFor(() =>
      expect(screen.getByTestId('my-cloud-status')).toHaveTextContent(FOLDERS.listed(1, 'Invoices', true)),
    );
    // Upload into it.
    const input = page.container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file picker');
    fireEvent.change(input, { target: { files: [new File(['scan'], 'scan.pdf')] } });
    await waitFor(() =>
      expect(screen.getByRole('log')).toHaveTextContent(UPLOAD.result('scan.pdf', UPLOAD.placed('Invoices'))),
    );
    expect(within(screen.getByRole('list', { name: 'Invoices' })).getByText('scan.pdf')).toBeInTheDocument();
    expect(stored(cloud)[0]?.files).toHaveLength(2);
    // Back, rename, delete.
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.allFiles }));
    await waitFor(() => expect(screen.getByRole('button', { name: FOLDERS.row('Invoices', 2) })).toHaveFocus());
    expect(topLevel()).toEqual(['Notes.txt']);
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.actions('Invoices') }));
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.rename }));
    const name = screen.getByRole('textbox', { name: FOLDER_DIALOG.name });
    await userEvent.clear(name);
    await userEvent.type(name, 'Bills{Enter}');
    await waitFor(() => expect(folderStatus()).toHaveTextContent('Folder Invoices renamed Bills.'));
    expect(screen.getByRole('button', { name: FOLDERS.row('Bills', 2) })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.actions('Bills') }));
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.delete }));
    const dialog = await screen.findByRole('dialog', { name: FOLDER_DIALOG.deleteTitle('Bills') });
    await userEvent.click(within(dialog).getByRole('button', { name: FOLDER_DIALOG.delete }));
    await waitFor(() => expect(folderStatus()).toHaveTextContent('Folder Bills deleted.'));
    expect(stored(cloud)).toEqual([]);
    expect(topLevel()).toEqual(['scan.pdf', 'Notes.txt', 'Plan.pdf']);
    expect(cloud.uploadFile).toHaveBeenCalledTimes(1);
  });

  it('a move that failed says so on the file, keeps it where it was, and Try again moves it', async () => {
    const cloud = fakeCloud();
    savedIn(cloud).index = {
      id: 700,
      text: writeFolderIndex({ folders: [{ id: 'invoices0001', name: 'Invoices', files: [] }] }),
    };
    cloud.saveFolderIndex.mockRejectedValueOnce(new FolderError({ kind: 'network' }));
    await connectedPage(cloud);
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.moveLabel('Plan.pdf') }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Invoices' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Plan.pdf wasn’t moved.');
    expect(topLevel()).toEqual(['Notes.txt', 'Plan.pdf']);
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.retryLabel('Plan.pdf') }));
    await waitFor(() => expect(topLevel()).toEqual(['Notes.txt']));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says how long to wait when the folders couldn’t be read, listing every file meanwhile', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const cloud = fakeCloud();
    savedIn(cloud).index = {
      id: 700,
      text: writeFolderIndex({ folders: [{ id: 'invoices0001', name: 'Invoices', files: [3] }] }),
    };
    cloud.loadFolderIndex.mockRejectedValueOnce(new FolderError({ kind: 'flood', waitSeconds: 90 }));
    await connectedPage(cloud);
    expect(await screen.findByText(FOLDERS.loadFlood(90))).toBeInTheDocument();
    expect(topLevel()).toEqual(['Notes.txt', 'Plan.pdf']);
    const retry = screen.getByRole('button', { name: FOLDERS.retry });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    await userEvent.click(retry);
    expect(await screen.findByRole('button', { name: FOLDERS.row('Invoices', 1) })).toBeInTheDocument();
    expect(topLevel()).toEqual(['Notes.txt']);
  });

  it('says a newer Xomoni’s folders can’t be changed here, and New folder and Move to do nothing', async () => {
    const cloud = fakeCloud();
    savedIn(cloud).index = { id: 700, text: '{"app":"xomoni-my-cloud","version":2,"folders":[]}' };
    await connectedPage(cloud);
    expect(screen.getByText(FOLDERS.newer)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.new }));
    await userEvent.click(screen.getByRole('button', { name: FOLDERS.moveLabel('Plan.pdf') }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(cloud.saveFolderIndex).not.toHaveBeenCalled();
    expect(savedIn(cloud).index?.id).toBe(700);
  });

  it('when Telegram ended the session during a delete, offers to connect again, the index as it was', async () => {
    const cloud = fakeCloud();
    savedIn(cloud).index = {
      id: 700,
      text: writeFolderIndex({ folders: [{ id: 'invoices0001', name: 'Invoices', files: [3] }] }),
    };
    cloud.saveFolderIndex.mockRejectedValueOnce(new FolderError({ kind: 'session-ended' }));
    const page = await connectedPage(cloud);
    await userEvent.click(await screen.findByRole('button', { name: FOLDERS.actions('Invoices') }));
    await userEvent.click(await screen.findByRole('menuitem', { name: FOLDERS.delete }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: FOLDER_DIALOG.delete }),
    );
    expect(await heading(INTRO.heading)).toBeInTheDocument();
    expect(screen.getByText(NOTICES.ended)).toBeInTheDocument();
    expect(page.state.envelope).toBeNull();
    expect(savedIn(cloud).index?.id).toBe(700);
  });

  it('says what the live region says in a folder, and while the folders are read', () => {
    const files = { files: [PLAN], next: null, loaded: true, loading: false, problem: null, lastPage: [3] };
    const folders = {
      kind: 'ready',
      index: { folders: [{ id: 'invoices0001', name: 'Invoices', files: [3] }] },
    } as const;
    const view = { step: 'connected', busy: false, files, open: FIRST_OPEN, uploads: [], folderWork: null } as const;
    expect(statusText({ ...view, folders: { kind: 'loading' }, inFolder: null })).toBe(
      `${CONNECTED.status} ${FILES.loading}`,
    );
    expect(statusText({ ...view, folders, inFolder: null })).toBe(FILES.listed(0, true));
    const inFolder = { id: 'invoices0001', files };
    expect(statusText({ ...view, folders, inFolder })).toBe(FOLDERS.listed(1, 'Invoices', true));
    expect(statusText({ ...view, folders, inFolder: { ...inFolder, files: { ...files, loading: true } } })).toBe(
      FILES.loadingMore,
    );
    expect(
      statusText({ ...view, folders, inFolder: { ...inFolder, files: { ...files, loaded: false, loading: true } } }),
    ).toBe(FILES.loading);
    expect(
      statusText({ ...view, folders, inFolder: { ...inFolder, files: { ...files, problem: { kind: 'network' } } } }),
    ).toBe(CONNECTED.status);
  });
});
