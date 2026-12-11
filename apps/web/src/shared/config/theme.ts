/**
 * The site's light and dark themes (#640, ADR-0065). xomoni.com is light for everyone who isn't signed in, always,
 * whatever this browser stored and whatever the operating system prefers. A signed-in person can choose Dark, or System
 * to follow the operating system, on their account page; the choice holds while they are signed in, and the site is
 * light again once they sign out or the session ends.
 *
 * The choice is kept in this browser's `localStorage`, under a key of its own for each account. A few lines of script
 * in the page's head (`THEME_SCRIPT`) apply it to `<html data-theme>` before the first paint, so a page never flashes
 * the wrong theme and every page stays static. The script applies it only while two cookies say the visitor is signed
 * in: Xomoni's marker (`SIGNED_IN_COOKIE`), written by the page once Supabase names a fully signed-in person and removed
 * at sign-out, and Supabase's own session cookie. Either one missing draws light.
 */

/** The choices a person has, in the order the switch shows them. */
export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;

/** A person's choice of theme: `system` follows the operating system's light or dark mode. */
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/** The theme a page is drawn in. */
export type Theme = 'light' | 'dark';

/** The choice of someone who hasn't made one, isn't signed in, or whose stored value can't be read: light. */
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'light';

/** The start of the `localStorage` key that holds an account's choice: `xomoni-theme:<account id>`. */
export const THEME_STORAGE_KEY = 'xomoni-theme';

/**
 * The marker cookie that says a person is signed in on this browser, its value their account id. Not a secret and not
 * a security check: the page writes it from the session Supabase already keeps in a readable cookie, and only the
 * theme reads it. It is not `httpOnly`, so the head script can read it before the first paint.
 */
export const SIGNED_IN_COOKIE = 'xomoni-signed-in';

/** How long the marker lasts unless removed sooner: as long as Supabase's session cookie (`SESSION_COOKIE_OPTIONS`). */
export const SIGNED_IN_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

/** The form an account id takes in the marker: a UUID's characters only, so it can't carry anything else. */
const ACCOUNT_ID = '[0-9a-f-]{1,64}';

/** The marker in a `document.cookie` string; its first group is the account id. */
const MARKER_PATTERN = `(?:^|;\\s*)${SIGNED_IN_COOKIE}=(${ACCOUNT_ID})(?:;|$)`;

/** Supabase's session cookie in a `document.cookie` string, whole or as its first chunk: `sb-<ref>-auth-token(.0)=`. */
const SESSION_PATTERN = '(?:^|;\\s*)sb-[^=;]+-auth-token(?:\\.0)?=[^;]';

/** The media query of an operating system in dark mode. */
export const DARK_SYSTEM_QUERY = '(prefers-color-scheme: dark)';

/** Whether `value` is an account id the marker may hold. */
export function isAccountId(value: unknown): value is string {
  return typeof value === 'string' && new RegExp(`^${ACCOUNT_ID}$`).test(value);
}

/**
 * The signed-in account a `document.cookie` string names: the marker's account id when Supabase's session cookie is
 * there too; null otherwise. The marker alone, left over from a session whose cookie has gone, names no one.
 */
export function signedInAccount(cookies: string): string | null {
  if (!new RegExp(SESSION_PATTERN).test(cookies)) return null;
  return new RegExp(MARKER_PATTERN).exec(cookies)?.[1] ?? null;
}

/** The `localStorage` key of `account`'s choice. */
export function themeStorageKey(account: string): string {
  return `${THEME_STORAGE_KEY}:${account}`;
}

/** A stored value as a choice: anything but a known choice, a missing value included, is the default, Light. */
export function parseThemePreference(value: unknown): ThemePreference {
  return THEME_PREFERENCES.find((choice) => choice === value) ?? DEFAULT_THEME_PREFERENCE;
}

/** The theme a choice draws: Light and Dark are themselves, System is the operating system's. */
export function resolveTheme(preference: ThemePreference, systemDark: boolean): Theme {
  if (preference === 'system') return systemDark ? 'dark' : 'light';
  return preference;
}

/**
 * The script in every page's head that applies the signed-in person's choice before the first paint: it sets
 * `data-theme` (the theme drawn) and `data-theme-preference` (the choice) on `<html>`. It repeats `signedInAccount`,
 * `parseThemePreference` and `resolveTheme` in plain ES5, as it runs before any bundle; the tests run it against them.
 * Not signed in, or storage that can't be read, as in some private windows, draws light. It is parser-inserted inline
 * script, which the Content-Security-Policy allows (`script-src 'unsafe-inline'`, ADR-0014) and Trusted Types don't
 * cover. It is one literal, with the cookie names, the storage key and the media query written out rather than built
 * from the constants above, so no value is ever turned into code; its tests hold it to them.
 */
export const THEME_SCRIPT = String.raw`(function(){var p=null,c='';try{c=document.cookie;}catch(e){}var m=/(?:^|;\s*)xomoni-signed-in=([0-9a-f-]{1,64})(?:;|$)/.exec(c);if(m&&/(?:^|;\s*)sb-[^=;]+-auth-token(?:\.0)?=[^;]/.test(c)){try{p=window.localStorage.getItem("xomoni-theme:"+m[1]);}catch(e){}}if(p!=='dark'&&p!=='system'){p='light';}var d=p==='dark';if(p==='system'){try{d=window.matchMedia("(prefers-color-scheme: dark)").matches;}catch(e){}}var r=document.documentElement;r.setAttribute('data-theme',d?'dark':'light');r.setAttribute('data-theme-preference',p);})();`;
