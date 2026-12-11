'use client';
// The signed-in person's choice of theme in the browser (#640, ADR-0065): read from and written to `localStorage` under
// their account's key, applied to `<html data-theme>`, and followed by every component that draws in a theme. Anyone
// not signed in gets light, whatever is stored. The page's head script (`THEME_SCRIPT`, `shared/config/theme.ts`)
// applies the choice before the first paint; this module keeps it applied as the choice, the sign-in, the operating
// system's mode or another tab changes it, and keeps the signed-in marker cookie the head script reads.
import { SKY_PAGE_BACKGROUND } from '@xomoni/fluent-theme/sky';
import { useSyncExternalStore } from 'react';
import {
  DARK_SYSTEM_QUERY,
  DEFAULT_THEME_PREFERENCE,
  SIGNED_IN_COOKIE,
  SIGNED_IN_COOKIE_MAX_AGE,
  THEME_STORAGE_KEY,
  type Theme,
  type ThemePreference,
  isAccountId,
  parseThemePreference,
  resolveTheme,
  signedInAccount,
  themeStorageKey,
} from '../config/theme';

/**
 * The browser bar's colour in each theme (`<meta name="theme-color">`): each Sky material theme's page background,
 * mist and the night ground (ADR-0064), as the root layout's `viewport` and `globals.css` paint them.
 */
export const THEME_COLOR: Readonly<Record<Theme, string>> = SKY_PAGE_BACKGROUND;

const listeners = new Set<() => void>();

/**
 * The choice made on this page and the account it was made for, and whether storage took it: a refused choice still
 * holds for that account until the page is left.
 */
let chosenHere: { account: string; preference: ThemePreference } | null = null;
let savedHere = true;

/** The account signed in on this browser, as the marker and Supabase's session cookie say together; null for no one. */
function currentAccount(): string | null {
  try {
    return signedInAccount(document.cookie);
  } catch {
    return null;
  }
}

/**
 * The choice: Light for anyone not signed in; for a signed-in person, their stored choice, Light when there is none or
 * it is unknown. A choice made on this page that storage refused, or storage that can't be read, gives this page's own
 * choice for that account, else Light.
 */
export function readThemePreference(): ThemePreference {
  const account = currentAccount();
  if (account === null) return DEFAULT_THEME_PREFERENCE;
  const here = chosenHere?.account === account ? chosenHere.preference : null;
  if (here && !savedHere) return here;
  try {
    return parseThemePreference(window.localStorage.getItem(themeStorageKey(account)));
  } catch {
    return here ?? DEFAULT_THEME_PREFERENCE;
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

function reapply() {
  applyThemePreference(readThemePreference());
  notify();
}

/**
 * Saves the signed-in person's `preference` in this browser and draws the page in it at once. A browser that refuses
 * storage still changes the page; the choice then lasts until the page is left. With no one signed in nothing is
 * saved and the page stays light: false.
 */
export function setThemePreference(preference: ThemePreference): boolean {
  const account = currentAccount();
  if (account === null) {
    reapply();
    return false;
  }
  chosenHere = { account, preference };
  try {
    window.localStorage.setItem(themeStorageKey(account), preference);
    savedHere = true;
  } catch {
    // Storage refused (a private window, a full quota): the page still changes, and keeps the choice while it is open.
    savedHere = false;
  }
  reapply();
  return true;
}

/**
 * Tells the theme who is signed in on this browser, as Supabase's session names them: `account` is their id, null when
 * no one is (signed out, the session ended, or a code from the authenticator app is still owed). It writes or removes
 * the marker cookie the head script reads, then draws the page in that person's choice, or light. An id that isn't a
 * UUID's characters counts as no one.
 */
export function setThemeAccount(account: string | null): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = isAccountId(account)
    ? `${SIGNED_IN_COOKIE}=${account}; Path=/; Max-Age=${SIGNED_IN_COOKIE_MAX_AGE}; SameSite=Lax${secure}`
    : `${SIGNED_IN_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  reapply();
}

/**
 * Subscribes `listener` to changes of the theme: a choice or a sign-in or sign-out here, a choice made in another tab
 * (`storage`), and the operating system's mode, which matters while the choice is System. While anyone listens, those changes are applied
 * to the page.
 */
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(`${THEME_STORAGE_KEY}:`)) reapply();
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
