/**
 * The site's light and dark themes as a person's choice (#640, ADR-0064). xomoni.com opens light, whatever the
 * operating system prefers; the person can choose Dark, or System to follow the operating system, in the footer or on
 * the account page. The choice is kept in this browser's `localStorage`, and a few lines of script in the page's head
 * (`THEME_SCRIPT`) apply it to `<html data-theme>` before the first paint, so a page never flashes the wrong theme and
 * every page stays static.
 */

/** The choices a person has, in the order the switch shows them. */
export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;

/** A person's choice of theme: `system` follows the operating system's light or dark mode. */
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/** The theme a page is drawn in. */
export type Theme = 'light' | 'dark';

/** The choice of someone who hasn't made one, or whose stored value can't be read: the site opens light. */
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'light';

/** The `localStorage` key that holds the choice. */
export const THEME_STORAGE_KEY = 'xomoni-theme';

/** The media query of an operating system in dark mode. */
export const DARK_SYSTEM_QUERY = '(prefers-color-scheme: dark)';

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
 * The script in every page's head that applies the stored choice before the first paint: it sets `data-theme` (the
 * theme drawn) and `data-theme-preference` (the choice) on `<html>`. It repeats `parseThemePreference` and
 * `resolveTheme` in plain ES5, as it runs before any bundle; the tests run it against both. When storage can't be read,
 * as in some private windows, it falls back to Light. It is parser-inserted inline script, which the
 * Content-Security-Policy allows (`script-src 'unsafe-inline'`, ADR-0014) and Trusted Types don't cover.
 */
export const THEME_SCRIPT = `(function(){var p=null;try{p=window.localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});}catch(e){}if(p!=='dark'&&p!=='system'){p='light';}var d=p==='dark';if(p==='system'){try{d=window.matchMedia(${JSON.stringify(DARK_SYSTEM_QUERY)}).matches;}catch(e){}}var r=document.documentElement;r.setAttribute('data-theme',d?'dark':'light');r.setAttribute('data-theme-preference',p);})();`;
