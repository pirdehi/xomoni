// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { SKY_DARK, SKY_GROUND } from '@xomoni/sky-material';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_IN_COOKIE, themeStorageKey } from '../config/theme';
import {
  THEME_COLOR,
  applyThemePreference,
  readThemePreference,
  setThemeAccount,
  setThemePreference,
  subscribeTheme,
  useTheme,
  useThemePreference,
} from './theme';

const ADA = '4b7c1f3e-0000-4000-8000-000000000001';
const GRACE = '4b7c1f3e-0000-4000-8000-000000000002';
const SESSION_COOKIE = 'sb-test-auth-token';

/** A `matchMedia` whose dark-mode answer the test sets, with listeners it can fire. */
function stubSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return dark;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
  return {
    listeners,
    change(next: boolean) {
      dark = next;
      listeners.forEach((l) => l());
    },
  };
}

/** Signs `account` in as the browser would: Supabase's session cookie, then the page marking it. */
function signIn(account = ADA) {
  document.cookie = `${SESSION_COOKIE}=base64-session; Path=/`;
  setThemeAccount(account);
}

/** Removes every cookie the tests write. */
function clearCookies() {
  for (const name of [SESSION_COOKIE, SIGNED_IN_COOKIE]) document.cookie = `${name}=; Path=/; Max-Age=0`;
}

const root = () => document.documentElement;
/**
 * The marker's value; empty when it is gone. happy-dom keeps a cookie expired with `Max-Age=0` as an empty one, where a
 * browser drops it (the e2e checks that), and an empty marker names no one.
 */
const marker = () =>
  document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith(`${SIGNED_IN_COOKIE}=`))
    ?.slice(SIGNED_IN_COOKIE.length + 1) ?? '';

beforeEach(() => {
  window.localStorage.clear();
  clearCookies();
  root().removeAttribute('data-theme');
  root().removeAttribute('data-theme-preference');
  document.head.innerHTML = `<meta name="theme-color" content="${THEME_COLOR.light}">`;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearCookies();
});

describe('reading the choice', () => {
  it('is Light for a visitor, whatever this browser stored and on a dark system', () => {
    stubSystem(true);
    window.localStorage.setItem(themeStorageKey(ADA), 'dark');
    window.localStorage.setItem('xomoni-theme', 'dark');
    expect(readThemePreference()).toBe('light');
  });

  it('is the signed-in person’s stored choice', () => {
    signIn();
    window.localStorage.setItem(themeStorageKey(ADA), 'system');
    expect(readThemePreference()).toBe('system');
  });

  it('is Light for a signed-in person who hasn’t chosen, even when another account on this browser chose Dark', () => {
    window.localStorage.setItem(themeStorageKey(GRACE), 'dark');
    signIn(ADA);
    expect(readThemePreference()).toBe('light');
  });

  it('is Light when the stored value is unknown', () => {
    signIn();
    window.localStorage.setItem(themeStorageKey(ADA), 'midnight');
    expect(readThemePreference()).toBe('light');
  });

  it('is Light when storage refuses to be read', () => {
    signIn();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(readThemePreference()).toBe('light');
  });

  it('is Light when the marker is left but Supabase’s session cookie has gone, as when the session ended', () => {
    signIn();
    window.localStorage.setItem(themeStorageKey(ADA), 'dark');
    document.cookie = `${SESSION_COOKIE}=; Path=/; Max-Age=0`;
    expect(readThemePreference()).toBe('light');
  });
});

describe('the signed-in marker', () => {
  it('names the account once signed in, and draws the page in its choice', () => {
    stubSystem(false);
    window.localStorage.setItem(themeStorageKey(ADA), 'dark');
    document.cookie = `${SESSION_COOKIE}=base64-session; Path=/`;
    setThemeAccount(ADA);
    expect(marker()).toBe(ADA);
    expect(root()).toHaveAttribute('data-theme', 'dark');
  });

  it('is removed at sign-out, and the page is light again, though the choice stays stored for next time', () => {
    stubSystem(false);
    signIn();
    setThemePreference('dark');
    setThemeAccount(null);
    expect(marker()).toBe('');
    expect(root()).toHaveAttribute('data-theme', 'light');
    expect(readThemePreference()).toBe('light');
    expect(window.localStorage.getItem(themeStorageKey(ADA))).toBe('dark');
  });

  it.each(['', 'ADA', '../../x', `${ADA}; Domain=evil.example`, '<script>'])(
    'is not written for an account id that isn’t a UUID’s characters (%j)',
    (account) => {
      stubSystem(false);
      document.cookie = `${SESSION_COOKIE}=base64-session; Path=/`;
      setThemeAccount(account);
      expect(marker()).toBe('');
      expect(root()).toHaveAttribute('data-theme', 'light');
    },
  );

  it('tells every listener when the person signs in or out', () => {
    stubSystem(false);
    const listener = vi.fn();
    const leave = subscribeTheme(listener);
    signIn();
    setThemeAccount(null);
    expect(listener).toHaveBeenCalledTimes(2);
    leave();
  });
});

describe('choosing a theme', () => {
  it('colours the browser bar with Sky material’s page in each theme: mist, and the night ground (ADR-0064)', () => {
    expect(THEME_COLOR).toEqual({ light: SKY_GROUND.mist, dark: SKY_DARK.ground });
  });

  it('stores the signed-in person’s choice and draws the page in it at once, the browser bar too', () => {
    stubSystem(false);
    signIn();
    expect(setThemePreference('dark')).toBe(true);
    expect(window.localStorage.getItem(themeStorageKey(ADA))).toBe('dark');
    expect(root()).toHaveAttribute('data-theme', 'dark');
    expect(root()).toHaveAttribute('data-theme-preference', 'dark');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', THEME_COLOR.dark);
  });

  it('refuses a choice from a visitor: nothing is stored and the page stays light', () => {
    stubSystem(false);
    expect(setThemePreference('dark')).toBe(false);
    expect(window.localStorage.length).toBe(0);
    expect(root()).toHaveAttribute('data-theme', 'light');
  });

  it('draws System in the system’s mode', () => {
    stubSystem(true);
    expect(applyThemePreference('system')).toBe('dark');
    stubSystem(false);
    expect(applyThemePreference('system')).toBe('light');
  });

  it('still changes the page when storage refuses the choice, for that account only', () => {
    stubSystem(false);
    signIn();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => setThemePreference('dark')).not.toThrow();
    expect(root()).toHaveAttribute('data-theme', 'dark');
    // The switch keeps showing the refused choice while the page is open.
    expect(readThemePreference()).toBe('dark');
    // Another account signing in on this page doesn't inherit it.
    signIn(GRACE);
    expect(readThemePreference()).toBe('light');
    vi.restoreAllMocks();
    signIn(ADA);
    setThemePreference('light');
  });

  it('keeps a choice made on a page whose storage can’t be read, while the page is open', () => {
    stubSystem(false);
    signIn();
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    setThemePreference('system');
    expect(readThemePreference()).toBe('system');
    read.mockRestore();
    setThemePreference('light');
  });

  it('tells every listener, and stops telling one that has left', () => {
    stubSystem(false);
    signIn();
    const listener = vi.fn();
    const leave = subscribeTheme(listener);
    setThemePreference('dark');
    expect(listener).toHaveBeenCalledTimes(1);
    leave();
    setThemePreference('light');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('following changes', () => {
  it('follows the system’s mode while the choice is System, and stops listening when no one is', () => {
    const system = stubSystem(false);
    signIn();
    setThemePreference('system');
    const { result, unmount } = renderHook(() => useTheme());
    expect(result.current).toBe('light');
    act(() => system.change(true));
    expect(result.current).toBe('dark');
    expect(root()).toHaveAttribute('data-theme', 'dark');
    unmount();
    expect(system.listeners.size).toBe(0);
  });

  it('ignores the system’s mode while the choice is Light or Dark, and for a visitor', () => {
    const system = stubSystem(false);
    signIn();
    setThemePreference('light');
    const { result } = renderHook(() => useTheme());
    act(() => system.change(true));
    expect(result.current).toBe('light');
    act(() => setThemeAccount(null));
    act(() => system.change(false));
    act(() => system.change(true));
    expect(root()).toHaveAttribute('data-theme', 'light');
  });

  it('takes a choice made in another tab by the same account', () => {
    stubSystem(false);
    signIn();
    const { result } = renderHook(() => useThemePreference());
    expect(result.current).toBe('light');
    act(() => {
      window.localStorage.setItem(themeStorageKey(ADA), 'dark');
      window.dispatchEvent(new StorageEvent('storage', { key: themeStorageKey(ADA), newValue: 'dark' }));
    });
    expect(result.current).toBe('dark');
    expect(root()).toHaveAttribute('data-theme', 'dark');
  });

  it('ignores another key changing in another tab', () => {
    stubSystem(false);
    renderHook(() => useTheme());
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'something-else', newValue: 'x' }));
    });
    expect(root()).not.toHaveAttribute('data-theme');
  });

  it('reads the theme the head script drew', () => {
    stubSystem(false);
    root().setAttribute('data-theme', 'dark');
    const { result } = renderHook(() => useTheme());
    expect(result.current).toBe('dark');
  });
});
