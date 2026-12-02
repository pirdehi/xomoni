import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Timers from '../src/engine/timers';
import {
  NotReady,
  PageError,
  WORKER_SIZE,
  WorkerGone,
  WorkerTab,
  notAnswered,
  workerBounds,
  workerTab,
} from '../src/engine/worker-tab';
import { WORKER_TAB, stubChrome } from './support/chrome';
import { page } from './support/engine';

// The real sleep runs on a Web Worker, which tests don't have; here it moves the fake clock forward instead.
vi.mock('../src/engine/timers', async (importOriginal) => {
  const actual = await importOriginal<typeof Timers>();
  return {
    ...actual,
    sleep: async (ms: number, signal?: AbortSignal) => {
      if (signal?.aborted) throw new actual.Aborted();
      vi.setSystemTime(Date.now() + Math.max(0, ms));
    },
  };
});

const NOW = Date.parse('2026-11-02T12:00:00Z');
const TAB_ID = WORKER_TAB.id;

let chrome: ReturnType<typeof stubChrome>;
let reload: Mock<(id: number) => Promise<void>>;
let worker: WorkerTab;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  chrome = stubChrome();
  reload = vi.fn<(id: number) => Promise<void>>(() => Promise.resolve());
  Object.assign(chrome.tabs, { reload });
  worker = new WorkerTab();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Makes the stub report the worker tab as open, as `chrome.storage.session` remembers it. */
function openTab() {
  chrome.storage.session.get.mockResolvedValue({ workerTab: TAB_ID });
  chrome.tabs.get.mockResolvedValue(WORKER_TAB);
}

describe('WorkerTab.current', () => {
  it('is null when no worker tab was opened', async () => {
    expect(await worker.current()).toBeNull();
    expect(chrome.storage.session.get).toHaveBeenCalledWith('workerTab');
    expect(chrome.tabs.get).not.toHaveBeenCalled();
  });

  it('finds the tab the session remembers, and keeps it for next time', async () => {
    openTab();

    expect(await worker.current()).toBe(TAB_ID);
    expect(await worker.current()).toBe(TAB_ID);
    expect(chrome.storage.session.get).toHaveBeenCalledOnce();
    expect(chrome.tabs.get).toHaveBeenCalledWith(TAB_ID);
  });

  it('forgets a tab the person closed', async () => {
    openTab();
    expect(await worker.current()).toBe(TAB_ID);
    chrome.tabs.get.mockRejectedValue(new Error(`No tab with id: ${TAB_ID}`));
    chrome.storage.session.get.mockResolvedValue({});

    expect(await worker.current()).toBeNull();
    expect(chrome.storage.session.remove).toHaveBeenCalledWith('workerTab');
    // Nothing is kept: the next lookup reads the session again.
    expect(await worker.current()).toBeNull();
    expect(chrome.storage.session.get).toHaveBeenCalledTimes(2);
  });

  it('ignores a stored value that is not a tab id', async () => {
    chrome.storage.session.get.mockResolvedValue({ workerTab: '7' });
    expect(await worker.current()).toBeNull();
    expect(chrome.tabs.get).not.toHaveBeenCalled();
  });
});

// Chrome unloads a tab to save memory by putting a new tab, with a new id, in its place (PLAYBOOK F5). The X window is
// still open: a job goes on in it, and never takes it for closed (#535).
describe('WorkerTab: a tab Chrome replaced, as when it unloads it', () => {
  const NEW_ID = 42;
  /** Chrome now knows the worker tab by `NEW_ID` only, unloaded. */
  function replaced() {
    chrome.tabs.get.mockImplementation((id?: number) =>
      id === NEW_ID
        ? Promise.resolve({ ...WORKER_TAB, id: NEW_ID, discarded: true })
        : Promise.reject(new Error(`No tab with id: ${id}`)),
    );
    chrome.tabs.onReplaced.dispatch(NEW_ID, TAB_ID);
  }

  it('follows the worker tab to its new id, and remembers it for the service worker', async () => {
    openTab();
    expect(await worker.current()).toBe(TAB_ID);

    replaced();

    expect(await worker.current()).toBe(NEW_ID);
    expect(await worker.discarded()).toBe(true);
    expect(chrome.storage.session.set).toHaveBeenCalledWith({ workerTab: NEW_ID });
  });

  it('loads the next page in the tab Chrome put in its place, opening no window', async () => {
    openTab();
    await worker.current();
    replaced();
    chrome.tabs.sendMessage.mockResolvedValueOnce(page({ bootId: 'old' })).mockResolvedValue(page({ bootId: 'new' }));

    expect(await worker.navigate('https://x.com/me', new AbortController().signal)).toMatchObject({ bootId: 'new' });
    expect(chrome.tabs.update).toHaveBeenCalledWith(NEW_ID, { url: 'https://x.com/me' });
    expect(chrome.windows.create).not.toHaveBeenCalled();
  });

  it('follows it from the id the session remembers, before this page has used it', async () => {
    worker.onClosed(() => {});
    openTab();

    replaced();

    await vi.waitFor(() => expect(chrome.storage.session.set).toHaveBeenCalledWith({ workerTab: NEW_ID }));
  });

  it('ignores another tab Chrome replaced', async () => {
    openTab();
    await worker.current();

    chrome.tabs.onReplaced.dispatch(NEW_ID, TAB_ID + 1);

    expect(await worker.current()).toBe(TAB_ID);
    expect(chrome.storage.session.set).not.toHaveBeenCalled();
  });

  it('listens to Chrome once, however often it is used', async () => {
    openTab();
    await worker.current();
    await worker.current();
    worker.onClosed(() => {});

    expect(chrome.tabs.onReplaced.addListener).toHaveBeenCalledOnce();
  });
});

describe('WorkerTab.open', () => {
  it('returns the worker tab that is already open', async () => {
    openTab();

    expect(await worker.open()).toBe(TAB_ID);
    expect(chrome.windows.create).not.toHaveBeenCalled();
  });

  it('opens x.com in its own small window in front, remembers it and keeps Chrome from unloading it', async () => {
    chrome.tabs.get.mockResolvedValue(WORKER_TAB);

    expect(await worker.open()).toBe(TAB_ID);

    // In front: a window that opens behind a maximized one stays hidden on macOS until it is shown once (#120).
    // A small popup without tabs, so the person's own tabs never land in it (#138).
    expect(chrome.windows.create).toHaveBeenCalledWith({
      url: 'https://x.com/home',
      focused: true,
      type: 'popup',
      width: 500,
      height: 760,
    });
    expect(chrome.storage.session.set).toHaveBeenCalledWith({ workerTab: TAB_ID });
    expect(chrome.tabs.update).toHaveBeenCalledWith(TAB_ID, { autoDiscardable: false });
    expect(await worker.current()).toBe(TAB_ID);
  });

  it('opens the page it is given', async () => {
    chrome.tabs.get.mockResolvedValue(WORKER_TAB);
    await worker.open('https://x.com/me/likes');
    expect(chrome.windows.create).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://x.com/me/likes' }));
  });

  it('fails clearly when Chrome opened a window without a tab', async () => {
    chrome.windows.create.mockResolvedValue({ id: WORKER_TAB.windowId, tabs: [] });

    await expect(worker.open()).rejects.toThrow('Could not open the X window');
    expect(chrome.storage.session.set).not.toHaveBeenCalled();
  });
});

describe('WorkerTab.keepLoaded and discarded (PLAYBOOK F5)', () => {
  it('does nothing without a worker tab', async () => {
    await worker.keepLoaded();
    expect(chrome.tabs.update).not.toHaveBeenCalled();
    expect(await worker.discarded()).toBe(false);
  });

  it('ignores Chrome refusing to keep the tab loaded', async () => {
    openTab();
    chrome.tabs.update.mockRejectedValue(new Error('Tabs cannot be edited right now'));

    await expect(worker.keepLoaded()).resolves.toBeUndefined();
  });

  it('tells whether Chrome unloaded the tab to save memory', async () => {
    openTab();
    expect(await worker.discarded()).toBe(false);

    const unloaded = { ...WORKER_TAB, discarded: true };
    chrome.tabs.get.mockResolvedValue(unloaded);
    expect(await worker.discarded()).toBe(true);
  });

  it('says not unloaded when the tab disappears while checking', async () => {
    openTab();
    chrome.tabs.get.mockResolvedValueOnce(WORKER_TAB).mockRejectedValueOnce(new Error('No tab'));
    expect(await worker.discarded()).toBe(false);
  });
});

describe('WorkerTab.focus', () => {
  it('does nothing without a worker tab', async () => {
    await worker.focus();
    expect(chrome.windows.update).not.toHaveBeenCalled();
  });

  it('brings the worker window to the front', async () => {
    openTab();

    await worker.focus();

    expect(chrome.tabs.update).toHaveBeenCalledWith(TAB_ID, { active: true });
    expect(chrome.windows.update).toHaveBeenCalledWith(WORKER_TAB.windowId, { focused: true });
  });

  it('restores a minimized worker window', async () => {
    openTab();
    chrome.windows.get.mockResolvedValue({ id: WORKER_TAB.windowId, state: 'minimized' });

    await worker.focus();

    expect(chrome.windows.update).toHaveBeenCalledWith(WORKER_TAB.windowId, { focused: true, state: 'normal' });
  });
});

describe('WorkerTab.close (#226)', () => {
  it('closes the X window it opened and forgets it', async () => {
    openTab();
    const remove = vi.fn(() => Promise.resolve());
    Object.assign(chrome.tabs, { remove });

    await worker.close();

    expect(remove).toHaveBeenCalledWith(TAB_ID);
    expect(chrome.storage.session.remove).toHaveBeenCalledWith('workerTab');
  });

  it('closes nothing without a worker tab, and doesn’t mind a tab already gone', async () => {
    const remove = vi.fn(() => Promise.reject(new Error('No tab with id')));
    Object.assign(chrome.tabs, { remove });

    await worker.close();
    expect(remove).not.toHaveBeenCalled();

    openTab();
    await expect(worker.close()).resolves.toBeUndefined();
  });
});

describe('WorkerTab.onClosed (#535)', () => {
  it('tells when the person closes the X window, and stops telling once unsubscribed', async () => {
    openTab();
    await worker.current();
    const closed = vi.fn();

    const stop = worker.onClosed(closed);
    chrome.tabs.onRemoved.dispatch(TAB_ID);
    expect(closed).toHaveBeenCalledOnce();

    stop();
    chrome.tabs.onRemoved.dispatch(TAB_ID);
    expect(closed).toHaveBeenCalledOnce();
    expect(chrome.tabs.onRemoved.removeListener).toHaveBeenCalledWith(
      chrome.tabs.onRemoved.addListener.mock.calls[0]![0],
    );
  });

  it('never tells of another tab closing, such as one of the person’s own x.com tabs', async () => {
    openTab();
    await worker.current();
    const closed = vi.fn();
    worker.onClosed(closed);

    chrome.tabs.onRemoved.dispatch(TAB_ID + 1, 99);

    expect(closed).not.toHaveBeenCalled();
  });

  it('knows the X window it opened itself', async () => {
    chrome.windows.create.mockImplementation(() => {
      openTab();
      return Promise.resolve({ id: WORKER_TAB.windowId, tabs: [WORKER_TAB] });
    });
    const closed = vi.fn();
    worker.onClosed(closed);
    await worker.open();

    chrome.tabs.onRemoved.dispatch(WORKER_TAB.id);

    expect(closed).toHaveBeenCalledOnce();
  });

  it('tells nobody when Xomoni closes the X window itself, as on signing out', async () => {
    openTab();
    await worker.current();
    Object.assign(chrome.tabs, { remove: vi.fn(() => Promise.resolve()) });
    const closed = vi.fn();
    worker.onClosed(closed);

    await worker.close();
    chrome.tabs.onRemoved.dispatch(TAB_ID);

    expect(closed).not.toHaveBeenCalled();
  });
});

describe('notAnswered (#196)', () => {
  it('turns Chrome’s messaging errors into words for the Activity log', () => {
    expect(
      notAnswered(
        new Error(
          'A listener indicated an asynchronous response by returning true, but the message channel closed before a response was received',
        ),
      ),
    ).toBe('The X page changed while Xomoni was reading it');
    expect(notAnswered(new Error('The message port closed before a response was received.'))).toBe(
      'The X page changed while Xomoni was reading it',
    );
    expect(notAnswered(new Error('Could not establish connection. Receiving end does not exist.'))).toBe(
      'The X page didn’t answer Xomoni',
    );
    expect(notAnswered(undefined)).toBe('The X page didn’t answer Xomoni');
  });
});

describe('WorkerTab.send', () => {
  it('throws WorkerGone without a worker tab, sending nothing', async () => {
    await expect(worker.send({ cmd: 'ping' })).rejects.toBeInstanceOf(WorkerGone);
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it('sends one actor command to the content script and returns its reply', async () => {
    openTab();
    chrome.tabs.sendMessage.mockResolvedValue({ outcome: 'done', http: 200 });

    expect(await worker.send({ cmd: 'delete', id: '123', handle: 'me', keep: [] })).toEqual({
      outcome: 'done',
      http: 200,
    });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      TAB_ID,
      {
        type: 'actor',
        command: { cmd: 'delete', id: '123', handle: 'me', keep: [] },
      },
      { frameId: 0 },
    );
  });

  it('throws NotReady when no content script answers in an open tab', async () => {
    openTab();

    const error = await worker.send({ cmd: 'ping' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(NotReady);
    // Chrome's own words never reach the Activity log (#196).
    expect((error as NotReady).message).toBe('The X page didn’t answer Xomoni');
  });

  it('says the page changed when Chrome closed the channel for a page going away (#196)', async () => {
    openTab();
    chrome.tabs.sendMessage.mockRejectedValue(
      new Error(
        'The page keeping the extension port is moved into back/forward cache, so the message channel is closed.',
      ),
    );

    await expect(worker.send({ cmd: 'ping' })).rejects.toThrow(
      new NotReady('The X page changed while Xomoni was reading it'),
    );
  });

  it('words a failure that is not an Error the same way', async () => {
    openTab();
    chrome.tabs.sendMessage.mockRejectedValue('port closed');

    await expect(worker.send({ cmd: 'ping' })).rejects.toThrow(new NotReady('The X page didn’t answer Xomoni'));
  });

  it('throws WorkerGone when the tab was closed while the command was on its way', async () => {
    chrome.storage.session.get.mockResolvedValue({ workerTab: TAB_ID });
    chrome.tabs.get.mockResolvedValueOnce(WORKER_TAB).mockRejectedValue(new Error('No tab'));

    await expect(worker.send({ cmd: 'scroll' })).rejects.toBeInstanceOf(WorkerGone);
  });

  it('throws PageError when the command reports an error', async () => {
    openTab();
    chrome.tabs.sendMessage.mockResolvedValue({ error: 'Could not find the post menu' });

    await expect(worker.send({ cmd: 'unlike', id: '9' })).rejects.toThrow(
      new PageError('Could not find the post menu'),
    );
  });
});

describe('WorkerTab.ping', () => {
  it('returns the page’s state', async () => {
    openTab();
    chrome.tabs.sendMessage.mockResolvedValue(page());
    expect(await worker.ping()).toEqual(page());
  });

  it('is null while no content script answers or the page reports an error', async () => {
    openTab();
    expect(await worker.ping()).toBeNull();
    chrome.tabs.sendMessage.mockResolvedValue({ error: 'boom' });
    expect(await worker.ping()).toBeNull();
  });

  it('throws WorkerGone when there is no worker tab', async () => {
    await expect(worker.ping()).rejects.toBeInstanceOf(WorkerGone);
  });
});

describe('WorkerTab.waitReady', () => {
  const signal = () => new AbortController().signal;

  it('returns the page at once when it answers', async () => {
    openTab();
    chrome.tabs.sendMessage.mockResolvedValue(page());

    expect(await worker.waitReady(signal())).toEqual(page());
    expect(Date.now()).toBe(NOW);
  });

  it('waits for a fresh page load when given the old page’s boot id', async () => {
    openTab();
    chrome.tabs.sendMessage
      .mockResolvedValueOnce(page({ bootId: 'old' }))
      .mockResolvedValueOnce(page({ bootId: 'old' }))
      .mockResolvedValue(page({ bootId: 'new' }));

    expect(await worker.waitReady(signal(), 'old')).toMatchObject({ bootId: 'new' });
    expect(Date.now()).toBe(NOW + 1_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads a tab Chrome unloaded at once, and only once', async () => {
    openTab();
    const unloaded = { ...WORKER_TAB, discarded: true };
    chrome.tabs.get.mockResolvedValue(unloaded);
    chrome.tabs.sendMessage
      .mockRejectedValueOnce(new Error('Could not establish connection'))
      .mockRejectedValueOnce(new Error('Could not establish connection'))
      .mockResolvedValue(page());

    expect(await worker.waitReady(signal())).toEqual(page());
    expect(reload).toHaveBeenCalledExactlyOnceWith(TAB_ID);
  });

  it('reloads a tab with no content script after 10 seconds, once', async () => {
    openTab();
    let pings = 0;
    chrome.tabs.sendMessage.mockImplementation(() => {
      pings++;
      return Date.now() >= NOW + 15_000 ? Promise.resolve(page()) : Promise.reject(new Error('No receiver'));
    });

    expect(await worker.waitReady(signal())).toEqual(page());
    expect(reload).toHaveBeenCalledExactlyOnceWith(TAB_ID);
    expect(pings).toBeGreaterThan(20);
  });

  it('throws NotReady when nothing answers in time', async () => {
    openTab();

    await expect(worker.waitReady(signal(), undefined, 5_000)).rejects.toThrow(
      new NotReady('The X window did not finish loading'),
    );
    expect(Date.now()).toBe(NOW + 5_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it('stops waiting when the person pauses', async () => {
    openTab();
    const controller = new AbortController();
    controller.abort();

    await expect(worker.waitReady(controller.signal)).rejects.toThrow('aborted');
  });

  it('throws WorkerGone when the tab is closed while it waits', async () => {
    await expect(worker.waitReady(signal())).rejects.toBeInstanceOf(WorkerGone);
  });

  // Not a failure of the job: the person closed the X window as Chrome reloaded it (#535).
  it('throws WorkerGone when the tab is closed as Chrome reloads it', async () => {
    openTab();
    const unloaded = { ...WORKER_TAB, discarded: true };
    chrome.tabs.get.mockResolvedValue(unloaded);
    reload.mockImplementation(() => {
      chrome.tabs.get.mockRejectedValue(new Error(`No tab with id: ${TAB_ID}`));
      return Promise.reject(new Error(`No tab with id: ${TAB_ID}`));
    });

    await expect(worker.waitReady(signal())).rejects.toBeInstanceOf(WorkerGone);
    expect(reload).toHaveBeenCalledExactlyOnceWith(TAB_ID);
  });
});

describe('WorkerTab.navigate', () => {
  // Closing the X window is how the person stops a job: a page load never opens it again (#535).
  it('throws WorkerGone when no worker window is open, and never opens one', async () => {
    await expect(worker.navigate('https://x.com/me/likes', new AbortController().signal)).rejects.toBeInstanceOf(
      WorkerGone,
    );
    expect(chrome.windows.create).not.toHaveBeenCalled();
    expect(chrome.tabs.update).not.toHaveBeenCalled();
  });

  it('throws WorkerGone when the window is closed as the page starts loading, opening none', async () => {
    openTab();
    chrome.tabs.sendMessage.mockResolvedValue(page());
    chrome.tabs.update.mockImplementation(() => {
      chrome.tabs.get.mockRejectedValue(new Error(`No tab with id: ${TAB_ID}`));
      return Promise.reject(new Error(`No tab with id: ${TAB_ID}`));
    });

    await expect(worker.navigate('https://x.com/me', new AbortController().signal)).rejects.toBeInstanceOf(WorkerGone);
    expect(chrome.windows.create).not.toHaveBeenCalled();
  });

  it('throws WorkerGone when the window is closed while the page loads', async () => {
    openTab();
    chrome.tabs.sendMessage.mockResolvedValueOnce(page({ bootId: 'old' }));
    chrome.tabs.update.mockImplementation(() => {
      chrome.tabs.get.mockRejectedValue(new Error(`No tab with id: ${TAB_ID}`));
      return Promise.resolve(WORKER_TAB);
    });

    await expect(worker.navigate('https://x.com/me', new AbortController().signal)).rejects.toBeInstanceOf(WorkerGone);
    expect(chrome.windows.create).not.toHaveBeenCalled();
  });

  it('passes on Chrome refusing the load while the window is still open', async () => {
    openTab();
    chrome.tabs.sendMessage.mockResolvedValue(page());
    chrome.tabs.update.mockRejectedValue(new Error('Cannot access a chrome:// URL'));

    await expect(worker.navigate('https://x.com/me', new AbortController().signal)).rejects.toThrow(
      'Cannot access a chrome:// URL',
    );
  });

  it('loads the page in the worker tab and waits for the new page, not the old one', async () => {
    openTab();
    chrome.tabs.sendMessage
      .mockResolvedValueOnce(page({ bootId: 'old' }))
      .mockResolvedValueOnce(page({ bootId: 'old' }));
    chrome.tabs.sendMessage.mockResolvedValue(page({ bootId: 'new', url: 'https://x.com/search?q=x' }));

    const info = await worker.navigate('https://x.com/search?q=x', new AbortController().signal);

    expect(chrome.tabs.update).toHaveBeenCalledWith(TAB_ID, { url: 'https://x.com/search?q=x' });
    expect(info).toMatchObject({ bootId: 'new' });
    expect(chrome.windows.create).not.toHaveBeenCalled();
  });

  it('loads the page even when the old page did not answer', async () => {
    openTab();
    chrome.tabs.sendMessage.mockRejectedValueOnce(new Error('No receiver')).mockResolvedValue(page());

    expect(await worker.navigate('https://x.com/home', new AbortController().signal)).toEqual(page());
    expect(chrome.tabs.update).toHaveBeenCalledWith(TAB_ID, { url: 'https://x.com/home' });
  });
});

describe('worker errors and the shared handle', () => {
  it('names a closed worker window', () => {
    expect(new WorkerGone()).toBeInstanceOf(Error);
    expect(new WorkerGone().message).toBe('The X window was closed');
    expect(new NotReady('x')).toBeInstanceOf(Error);
    expect(new PageError('x')).toBeInstanceOf(Error);
  });

  it('shares one worker handle between the engine and the dashboard', () => {
    expect(workerTab).toBeInstanceOf(WorkerTab);
  });
});

describe('workerBounds: where the X window opens (#138)', () => {
  it('docks it to the bottom-right corner of the screen the dashboard is on', () => {
    expect(workerBounds({ availLeft: 0, availTop: 25, availWidth: 1470, availHeight: 931 })).toEqual({
      width: 500,
      height: 760,
      left: 970,
      top: 196,
    });
  });

  it('follows a second screen, wherever it sits', () => {
    expect(workerBounds({ availLeft: -1920, availTop: 0, availWidth: 1920, availHeight: 1080 })).toEqual({
      width: 500,
      height: 760,
      left: -500,
      top: 320,
    });
  });

  it('shrinks to fit a screen smaller than the window', () => {
    expect(workerBounds({ availLeft: 0, availTop: 0, availWidth: 480, availHeight: 600 })).toEqual({
      width: 480,
      height: 600,
      left: 0,
      top: 0,
    });
  });

  it('gives only the size when the screen is unknown', () => {
    expect(workerBounds(undefined)).toEqual(WORKER_SIZE);
    expect(workerBounds({ availWidth: 0, availHeight: 0 })).toEqual(WORKER_SIZE);
  });

  it('treats a screen without availLeft or availTop as starting at the corner', () => {
    expect(workerBounds({ availWidth: 1000, availHeight: 800 })).toEqual({
      width: 500,
      height: 760,
      left: 500,
      top: 40,
    });
  });
});
