'use client';
// The person's choice of theme in the browser (#640, ADR-0064): read from and written to `localStorage`, applied to
// `<html data-theme>`, and followed by every component that draws in a theme. The page's head script
// (`THEME_SCRIPT`, `shared/config/theme.ts`) applies the stored choice before the first paint; this module keeps it
// applied as the choice, the operating system's mode or another tab changes it.
import { useSyncExternalStore } from 'react';
import {
  DARK_SYSTEM_QUERY,
  DEFAULT_THEME_PREFERENCE,
  THEME_STORAGE_KEY,
  type Theme,
  type ThemePreference,
  parseThemePreference,
  resolveTheme,
} from '../config/theme';

/** The browser bar's colour in each theme (`<meta name="theme-color">`): each theme's page background. */
export const THEME_COLOR: Readonly<Record<Theme, string>> = { light: '#f4f4f1', dark: '#0d0d0d' };

const listeners = new Set<() => void>();

/** The choice made on this page, and whether storage took it: a refused choice still holds until the page is left. */
let chosenHere: ThemePreference | null = null;
let savedHere = true;

/**
 * The choice: the stored one; Light when there is none or it is unknown. A choice made on this page that storage
 * refused, or storage that can't be read, gives this page's own choice, else Light.
 */
export function readThemePreference(): ThemePreference {
  if (chosenHere && !savedHere) return chosenHere;
  try {
    return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return chosenHere ?? DEFAULT_THEME_PREFERENCE;
  }
}

function systemIsDark(): boolean {
  try {
    return window.matchMedia(DARK_SYSTEM_QUERY).matches;
  } catch {
    return false;
  }
}

/**
 * Draws the page in the theme `preference` gives: `data-theme` and `data-theme-preference` on `<html>`, as the head
 * script sets them, and the browser bar's colour.
 */
export function applyThemePreference(preference: ThemePreference): Theme {
  const theme = resolveTheme(preference, systemIsDark());
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-theme-preference', preference);
  for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
    meta.setAttribute('content', THEME_COLOR[theme]);
  return theme;
}

function notify() {
  for (const listener of listeners) listener();
}

/**
 * Saves `preference` in this browser and draws the page in it at once. A browser that refuses storage still changes
 * the page; the choice then lasts until the page is left.
 */
export function setThemePreference(preference: ThemePreference): void {
  chosenHere = preference;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    savedHere = true;
  } catch {
    // Storage refused (a private window, a full quota): the page still changes, and keeps the choice while it is open.
    savedHere = false;
  }
  applyThemePreference(preference);
  notify();
}

/**
 * Subscribes `listener` to changes of the theme: a choice made here, one made in another tab (`storage`), and the
 * operating system's mode, which matters while the choice is System. While anyone listens, those changes are applied
 * to the page.
 */
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  const reapply = () => {
    applyThemePreference(readThemePreference());
    notify();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === THEME_STORAGE_KEY) reapply();
  };
  const onSystem = () => {
    if (readThemePreference() === 'system') reapply();
  };
  let media: MediaQueryList | undefined;
  try {
    media = window.matchMedia(DARK_SYSTEM_QUERY);
  } catch {
    media = undefined;
  }
  window.addEventListener('storage', onStorage);
  media?.addEventListener('change', onSystem);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
    media?.removeEventListener('change', onSystem);
  };
}

/** The theme the page is drawn in now, as `<html data-theme>` says; Light when it says nothing else. */
function drawnTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** The person's choice of theme, following its changes; Light while rendering on the server and hydrating. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribeTheme, readThemePreference, () => DEFAULT_THEME_PREFERENCE);
}

/**
 * The theme the page is drawn in, following the choice and, under System, the operating system; Light while rendering
 * on the server and hydrating, as the server's HTML is.
 */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, drawnTheme, () => 'light');
}
