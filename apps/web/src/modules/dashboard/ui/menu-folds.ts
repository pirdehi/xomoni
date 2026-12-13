'use client';
// Which of the brand-first sidebar's folds are open (founder, 2026-12-13): *My brand* open, *My Channels* closed, and
// X inside it closed, on every page, whatever page it is, until the person opens or closes one. Their choice lasts
// while the tab does (`sessionStorage`), across pages and reloads, so a place picked under X keeps X open on its page;
// a new tab starts from the defaults again, and so does every sign-in: the sign-in and sign-up windows forget the
// choice (`ResetMenuFolds`). Storage that refuses still keeps the choice for this page. The server draws the defaults;
// the browser draws the stored choice once it has hydrated.
import { useEffect, useSyncExternalStore } from 'react';

/** The sidebar's folds: the *My brand* group, the *My Channels* group, and X, a channel inside *My Channels*. */
export type MenuFold = 'brand' | 'channels' | 'x';

/** Each fold's state before the person changes it: *My brand* open, *My Channels* and X closed. */
export const MENU_FOLD_DEFAULTS: Readonly<Record<MenuFold, boolean>> = { brand: true, channels: false, x: false };

/** The `sessionStorage` key of a fold's state, `'1'` open or `'0'` closed. */
export function menuFoldKey(fold: MenuFold): string {
  return `xomoni.menu.${fold}`;
}

const listeners = new Set<() => void>();
/** Choices storage refused, kept for this page. */
const refused = new Map<MenuFold, boolean>();

/** A fold's state: the person's choice in this tab, else its default. */
export function readMenuFold(fold: MenuFold): boolean {
  const kept = refused.get(fold);
  if (kept !== undefined) return kept;
  try {
    const stored = window.sessionStorage.getItem(menuFoldKey(fold));
    return stored === null ? MENU_FOLD_DEFAULTS[fold] : stored === '1';
  } catch {
    return MENU_FOLD_DEFAULTS[fold];
  }
}

/** Every fold: the order is the sidebar's. */
const FOLDS: readonly MenuFold[] = ['brand', 'channels', 'x'];

/** Forgets the person's choices, so every fold is at its default again. */
export function resetMenuFolds(): void {
  refused.clear();
  try {
    for (const fold of FOLDS) window.sessionStorage.removeItem(menuFoldKey(fold));
  } catch {
    // Nothing stored that could be read either: the defaults hold.
  }
  for (const listener of listeners) listener();
}

/**
 * Drawn by the sign-in and sign-up windows (`modules/auth`'s `ui/auth-windows.tsx`), it draws nothing and forgets the
 * folds once in the browser, so whoever signs in next, in this tab too, finds *My brand* open and *My Channels* and X
 * closed (founder, 2026-12-13, #694).
 */
export function ResetMenuFolds(): null {
  useEffect(() => resetMenuFolds(), []);
  return null;
}

/** Opens or closes a fold for the rest of the tab, and redraws every place that shows it. */
export function writeMenuFold(fold: MenuFold, open: boolean): void {
  try {
    window.sessionStorage.setItem(menuFoldKey(fold), open ? '1' : '0');
    refused.delete(fold);
  } catch {
    refused.set(fold, open);
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * A fold's state and the way to toggle it. The sidebar and the phone's *More* share X's, so opening X in one opens it
 * in the other.
 */
export function useMenuFold(fold: MenuFold): { open: boolean; toggle: () => void } {
  const open = useSyncExternalStore(
    subscribe,
    () => readMenuFold(fold),
    () => MENU_FOLD_DEFAULTS[fold],
  );
  return { open, toggle: () => writeMenuFold(fold, !readMenuFold(fold)) };
}
