// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY } from '../config/theme';
import {
  THEME_COLOR,
  applyThemePreference,
  readThemePreference,
  setThemePreference,
  subscribeTheme,
  useTheme,
  useThemePreference,
} from './theme';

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

const root = () => document.documentElement;

beforeEach(() => {
  window.localStorage.clear();
  root().removeAttribute('data-theme');
  root().removeAttribute('data-theme-preference');
  document.head.innerHTML = '<meta name="theme-color" content="#f4f4f1">';
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('reading the choice', () => {
  it('is Light when nothing is stored, even on a dark system', () => {
    stubSystem(true);
    expect(readThemePreference()).toBe('light');
  });

  it('is Light when the stored value is unknown', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'midnight');
    expect(readThemePreference()).toBe('light');
  });

  it('is Light when storage refuses to be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(readThemePreference()).toBe('light');
  });
});

describe('choosing a theme', () => {
  it('stores the choice and draws the page in it at once, the browser bar too', () => {
    stubSystem(false);
    setThemePreference('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(root()).toHaveAttribute('data-theme', 'dark');
    expect(root()).toHaveAttribute('data-theme-preference', 'dark');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', THEME_COLOR.dark);
  });

  it('draws System in the system’s mode', () => {
    stubSystem(true);
    expect(applyThemePreference('system')).toBe('dark');
    stubSystem(false);
    expect(applyThemePreference('system')).toBe('light');
  });

  it('still changes the page when storage refuses the choice', () => {
    stubSystem(false);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => setThemePreference('dark')).not.toThrow();
    expect(root()).toHaveAttribute('data-theme', 'dark');
    // The switch keeps showing the refused choice while the page is open.
    expect(readThemePreference()).toBe('dark');
    vi.restoreAllMocks();
    setThemePreference('light');
    window.localStorage.clear();
  });

  it('keeps a choice made on a page whose storage can’t be read, while the page is open', () => {
    stubSystem(false);
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    setThemePreference('system');
    expect(readThemePreference()).toBe('system');
    read.mockRestore();
    setThemePreference('light');
    window.localStorage.clear();
  });

  it('tells every listener, and stops telling one that has left', () => {
    stubSystem(false);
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
    setThemePreference('system');
    const { result, unmount } = renderHook(() => useTheme());
    expect(result.current).toBe('light');
    act(() => system.change(true));
    expect(result.current).toBe('dark');
    expect(root()).toHaveAttribute('data-theme', 'dark');
    unmount();
    expect(system.listeners.size).toBe(0);
  });

  it('ignores the system’s mode while the choice is Light or Dark', () => {
    const system = stubSystem(false);
    setThemePreference('light');
    const { result } = renderHook(() => useTheme());
    act(() => system.change(true));
    expect(result.current).toBe('light');
    expect(root()).toHaveAttribute('data-theme', 'light');
  });

  it('takes a choice made in another tab', () => {
    stubSystem(false);
    const { result } = renderHook(() => useThemePreference());
    expect(result.current).toBe('light');
    act(() => {
      window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' }));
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
