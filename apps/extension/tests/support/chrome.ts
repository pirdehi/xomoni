import { vi } from 'vitest';

/** The worker tab the stub reports, when one is open. */
export const WORKER_TAB = { id: 7, windowId: 3 };

/** A `chrome.tabs.onRemoved` listener: the closed tab's id, and whether its window closed with it. */
type TabRemoved = (tabId: number, info: { windowId: number; isWindowClosing: boolean }) => void;

/**
 * A minimal `chrome` for dashboard tests: every API the dashboard calls, as `vi.fn` mocks that answer like
 * Chrome does with no worker tab open. Tests override single methods, e.g.
 * `chrome.tabs.sendMessage.mockResolvedValue(page)`. Installed with `vi.stubGlobal`; undo with
 * `vi.unstubAllGlobals()`.
 */
export function stubChrome() {
  // chrome.storage.local, in memory, with change events like Chrome's.
  const local = new Map<string, unknown>();
  const changeListeners = new Set<
    (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void
  >();
  const emit = (key: string, oldValue: unknown, newValue: unknown) => {
    for (const listener of changeListeners) listener({ [key]: { oldValue, newValue } }, 'local');
  };
  // chrome.tabs.onRemoved and onReplaced, keeping their listeners, so a test can close or replace a tab as Chrome
  // reports it (`dispatch`).
  const removedListeners = new Set<TabRemoved>();
  const replacedListeners = new Set<(addedTabId: number, removedTabId: number) => void>();
  const chrome = {
    runtime: {
      id: 'test-extension',
      getURL: vi.fn((path: string) => `chrome-extension://test-extension/${path}`),
      getManifest: vi.fn(() => ({ version: '0.3.0' })),
      sendMessage: vi.fn(() => Promise.resolve(undefined)),
      onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    tabs: {
      get: vi.fn((): Promise<typeof WORKER_TAB> => Promise.reject(new Error('No tab with id'))),
      update: vi.fn(() => Promise.resolve(WORKER_TAB)),
      sendMessage: vi.fn((): Promise<unknown> => Promise.reject(new Error('Could not establish connection'))),
      onRemoved: {
        addListener: vi.fn((listener: TabRemoved) => void removedListeners.add(listener)),
        removeListener: vi.fn((listener: TabRemoved) => void removedListeners.delete(listener)),
        /** Test only: tells the listeners that `tabId` closed with its window, as when the person closes it. */
        dispatch: (tabId: number, windowId = WORKER_TAB.windowId) => {
          for (const listener of [...removedListeners]) listener(tabId, { windowId, isWindowClosing: true });
        },
      },
      onReplaced: {
        addListener: vi.fn((listener: (addedTabId: number, removedTabId: number) => void) => {
          replacedListeners.add(listener);
        }),
        /** Test only: tells the listeners that Chrome replaced `removedTabId` with `addedTabId`, as when it unloads a tab. */
        dispatch: (addedTabId: number, removedTabId: number) => {
          for (const listener of [...replacedListeners]) listener(addedTabId, removedTabId);
        },
      },
    },
    windows: {
      create: vi.fn(() => Promise.resolve({ id: WORKER_TAB.windowId, tabs: [WORKER_TAB] })),
      get: vi.fn(() => Promise.resolve({ id: WORKER_TAB.windowId, state: 'normal' })),
      update: vi.fn(() => Promise.resolve(undefined)),
    },
    downloads: {
      download: vi.fn(() => Promise.resolve(1)),
      search: vi.fn(() => Promise.resolve([{ state: 'complete' }])),
      erase: vi.fn(() => Promise.resolve([1])),
    },
    notifications: {
      create: vi.fn(() => Promise.resolve('')),
      clear: vi.fn(() => Promise.resolve(true)),
    },
    storage: {
      local: {
        get: vi.fn((key: string) => Promise.resolve(local.has(key) ? { [key]: local.get(key) } : {})),
        set: vi.fn((items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) {
            const old = local.get(key);
            local.set(key, value);
            emit(key, old, value);
          }
          return Promise.resolve();
        }),
        remove: vi.fn((key: string) => {
          const old = local.get(key);
          local.delete(key);
          emit(key, old, undefined);
          return Promise.resolve();
        }),
      },
      onChanged: {
        addListener: vi.fn((listener: Parameters<typeof changeListeners.add>[0]) => changeListeners.add(listener)),
        removeListener: vi.fn((listener: Parameters<typeof changeListeners.add>[0]) =>
          changeListeners.delete(listener),
        ),
      },
      session: {
        get: vi.fn(() => Promise.resolve({})),
        set: vi.fn(() => Promise.resolve(undefined)),
        remove: vi.fn(() => Promise.resolve(undefined)),
      },
    },
  };
  vi.stubGlobal('chrome', chrome);
  return chrome;
}
